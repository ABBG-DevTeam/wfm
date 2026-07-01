import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, Repository } from 'typeorm';
import { AppException, RESPONSE_CODE } from '@app/common';
import { Attendance } from '../../entities/attendance.entity';
import type { TenantCtx } from '../../tenant/tenant.decorator';
import { masterScope } from '../access-policy';
import { PrincipalScopeService } from '../principal.guard';
import { applySiteScope, siteScopeIds, type SiteScope } from '../dashboard/site-scope';
import { pageArgs, toPage } from '../pagination';
import { ListAttendancesQuery, SaveAttendanceDto } from './attendances.dto';

/**
 * ── 출역현황 ──────────────────────────────────────────────────────────────
 * 개인 기록이 아니라 **일자 × 현장 × 구분**의 집계다(엔티티 주석 참고).
 *
 * 저장이 upsert인 이유: 같은 날 같은 현장을 두 번 입력하면 새 행이 아니라 **정정**이다.
 * insert로 두면 하루에 2행이 쌓여 출역 그래프가 두 배로 뛴다. 유니크 제약이 그걸 막고,
 * 서비스는 그 제약에 맞춰 갱신한다.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Injectable()
export class AttendancesService {
  constructor(
    @InjectRepository(Attendance) private readonly attendances: Repository<Attendance>,
    private readonly dataSource: DataSource,
    private readonly scopes: PrincipalScopeService,
  ) {}

  async list(ctx: TenantCtx, q: ListAttendancesQuery) {
    const filter = this.scopes.attendances(await this.scopes.resolve(ctx));
    if (filter.empty) return toPage([[], 0], q);

    const where: Record<string, unknown> = { ...masterScope(ctx), ...toAttWhere(filter.where) };
    if (q.siteId) where.siteId = q.siteId;
    if (q.group) where.group = q.group;
    if (q.from && q.to) where.workDate = Between(q.from, q.to);

    return toPage(
      await this.attendances.findAndCount({
        where,
        order: { workDate: 'DESC', group: 'ASC' },
        ...pageArgs(q),
      }),
      q,
    );
  }

  /** 하루치 3구분을 한 트랜잭션에서 upsert */
  async save(ctx: TenantCtx, dto: SaveAttendanceDto) {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Attendance);
      const saved: Attendance[] = [];

      for (const row of dto.rows) {
        const existing = await repo.findOne({
          where: {
            tenantId: ctx.orgId,
            siteId: dto.siteId,
            workDate: dto.workDate,
            group: row.group,
          },
        });
        const values = {
          male: row.male ?? 0,
          female: row.female ?? 0,
          other: row.other ?? 0,
          foreigner: row.foreigner ?? 0,
          elderly: row.elderly ?? 0,
          newcomer: row.newcomer ?? 0,
        };
        saved.push(
          await repo.save(
            existing
              ? Object.assign(existing, values)
              : repo.create({
                  tenantId: ctx.orgId,
                  createdBy: ctx.userId,
                  siteId: dto.siteId,
                  workDate: dto.workDate,
                  group: row.group,
                  ...values,
                }),
          ),
        );
      }
      return saved;
    });
  }

  /**
   * ⚠️ **상세·삭제도 목록과 같은 스코프를 쓴다.**
   * 목록은 `activityScope`로 걸러 놓고 상세만 `masterScope`로 두면,
   * 목록에서 안 보이는 기록을 `/:id`로 직접 불러 그대로 읽을 수 있다(IDOR).
   * 스코프가 하나라도 어긋나면 그 리소스의 접근 정책은 없는 것과 같다.
   */
  async get(ctx: TenantCtx, id: string) {
    const filter = this.scopes.attendances(await this.scopes.resolve(ctx));
    if (filter.empty) throw AppException.notFound(RESPONSE_CODE.ATTENDANCE_NOT_FOUND);
    const found = await this.attendances.findOne({
      where: { id, ...masterScope(ctx), ...toAttWhere(filter.where) },
    });
    if (!found) throw AppException.notFound(RESPONSE_CODE.ATTENDANCE_NOT_FOUND);
    return found;
  }

  async remove(ctx: TenantCtx, id: string) {
    const filter = this.scopes.attendances(await this.scopes.resolve(ctx));
    if (filter.empty) throw AppException.notFound(RESPONSE_CODE.ATTENDANCE_NOT_FOUND);
    const found = await this.attendances.findOne({
      where: { id, ...masterScope(ctx), ...toAttWhere(filter.where) },
    });
    if (!found) throw AppException.notFound(RESPONSE_CODE.ATTENDANCE_NOT_FOUND);
    await this.attendances.remove(found);
    return { id };
  }

  /**
   * ── 일자별 추이 — 대시보드 출역 그래프 ────────────────────────────────
   * 구분별 총원(남+여+기타)을 날짜순으로. 부분집합(외국인·고령자)은 더하지 않는다.
   *
   * **구간의 모든 날짜를 채운다.** 데이터가 있는 날만 돌려주면 7일 구간에 이틀치만
   * 입력됐을 때 x축이 두 칸으로 줄어, 6일 떨어진 두 점이 **붙어 보인다** — 추세가 왜곡된다.
   * 출역이 0인 날(휴일)도 0으로 보여야 맞다.
   *
   * 날짜는 `YYYY-MM-DD` 문자열로 맞춘다. pg `date` 컬럼을 그대로 두면 드라이버가
   * Date 객체로 주고 JSON에서 `2026-07-22T00:00:00.000Z`가 되는데, 화면은 날짜만 쓴다.
   */
  async trend(ctx: TenantCtx, scope: SiteScope, from: string, to: string) {
    const qb = this.attendances
      .createQueryBuilder('a')
      /**
       * `::text` 캐스팅 — 드라이버가 Date로 바꾸기 전에 문자열로 고정한다.
       *
       * ⚠️ 컬럼명을 **큰따옴표로 감싸야 한다**(`a."workDate"::text`).
       * `a.workDate::text`처럼 쓰면 TypeORM이 이걸 프로퍼티 경로로 못 풀어서 원문 그대로
       * 넘기고, Postgres는 따옴표 없는 식별자를 소문자로 접어 `a.workdate does not exist`로
       * 터진다. 캐스팅을 붙이는 순간 별칭 해석이 꺼진다는 걸 기억할 것.
       */
      .select('a."workDate"::text', 'workDate')
      .addSelect('a.group', 'group')
      .addSelect('SUM(a.male + a.female + a.other)', 'total')
      .where('a.tenantId = :tenantId', { tenantId: ctx.orgId })
      .andWhere('a.workDate BETWEEN :from AND :to', { from, to });
    applySiteScope(qb, 'a', scope);

    const rows = await qb
      .groupBy('a."workDate"')
      .addGroupBy('a.group')
      .orderBy('a."workDate"', 'ASC')
      .getRawMany<{ workDate: string; group: string; total: string }>();

    const days = eachDay(from, to);
    const series: Record<string, number[]> = { worker: [], manager: [], engineer: [] };
    for (const day of days) {
      for (const g of Object.keys(series)) {
        const hit = rows.find((r) => r.workDate === day && r.group === g);
        series[g].push(hit ? Number(hit.total) : 0);
      }
    }
    return { days, ...series };
  }
}

/** ScopeFilter → TypeORM where */
function toAttWhere(w: Record<string, unknown>): Record<string, unknown> {
  if ('siteIds' in w) return siteScopeIds({ siteIds: w.siteIds as string[] });
  return w;
}

/**
 * from~to 사이의 모든 날짜를 `YYYY-MM-DD`로. 양 끝 포함.
 * 구간이 뒤집혀 있거나 값이 깨졌으면 빈 배열 — 무한 루프를 만들지 않는다.
 */
function eachDay(from: string, to: string): string[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return [];
  // 상한 400일 — 잘못된 입력이 메모리를 먹지 않게
  const days: string[] = [];
  for (let t = start; t <= end && days.length < 400; t += 86_400_000) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}
