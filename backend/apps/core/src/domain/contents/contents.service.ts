import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, ILike, Repository } from 'typeorm';
import { AppException, RESPONSE_CODE } from '@app/common';
import { Notice } from '../../entities/notice.entity';
import { Reference } from '../../entities/reference.entity';
import { Voc } from '../../entities/voc.entity';
import { VocComment } from '../../entities/voc-comment.entity';
import type { TenantCtx } from '../../tenant/tenant.decorator';
import { masterScope } from '../access-policy';
import { pageArgs, toPage } from '../pagination';
import {
  CreateNoticeDto,
  CreateReferenceDto,
  CreateVocDto,
  ListNoticesQuery,
  ListReferencesQuery,
  ListVocsQuery,
  ReplyVocDto,
  SaveNoticeDto,
  SaveReferenceDto,
} from './contents.dto';

const today = () => new Date().toISOString().slice(0, 10);

/**
 * ── 콘텐츠 — 공지 · 자료실 · VOC ──────────────────────────────────────────
 * 셋을 한 서비스에 둔 이유: 전부 "제목 + 본문 + 첨부 + 목록" 구조의 게시판이고,
 * 각각 서비스를 만들면 같은 코드가 세 벌 생긴다. 다만 **엔티티는 나눠 뒀다** —
 * 필터 축(대상 / 현장·라인 / 상태·유형)이 서로 달라서 한 테이블로 합치면
 * 양쪽 다 안 쓰는 nullable 컬럼이 절반씩 남는다.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Injectable()
export class ContentsService {
  constructor(
    @InjectRepository(Notice) private readonly notices: Repository<Notice>,
    @InjectRepository(Reference) private readonly references: Repository<Reference>,
    @InjectRepository(Voc) private readonly vocs: Repository<Voc>,
    @InjectRepository(VocComment) private readonly comments: Repository<VocComment>,
    private readonly dataSource: DataSource,
  ) {}

  // ── 공지 ──────────────────────────────────────────────────────────────

  async listNotices(ctx: TenantCtx, q: ListNoticesQuery) {
    const base: Record<string, unknown> = { ...masterScope(ctx) };
    if (q.target) base.target = q.target;
    if (q.siteId) base.siteId = q.siteId;
    if (q.pinned !== undefined) base.pinned = q.pinned;

    const where = q.keyword ? { ...base, subject: ILike(`%${q.keyword}%`) } : base;
    return toPage(
      await this.notices.findAndCount({
        where,
        // 상단고정이 먼저, 그다음 최신순 — 대시보드 "실시간 공지"가 이 순서로 5건을 가져간다
        order: { pinned: 'DESC', writtenAt: 'DESC' },
        ...pageArgs(q),
      }),
      q,
    );
  }

  async getNotice(ctx: TenantCtx, id: string) {
    const found = await this.notices.findOne({ where: { id, ...masterScope(ctx) } });
    if (!found) throw AppException.notFound(RESPONSE_CODE.NOTICE_NOT_FOUND);
    // 조회수는 부수효과라 실패해도 본문 조회를 막지 않는다
    await this.notices.increment({ id }, 'viewCount', 1).catch(() => undefined);
    return found;
  }

  createNotice(ctx: TenantCtx, dto: CreateNoticeDto) {
    return this.notices.save(
      this.notices.create({
        ...dto,
        writtenAt: dto.writtenAt ?? today(),
        tenantId: ctx.orgId,
        createdBy: ctx.userId,
      }),
    );
  }

  async updateNotice(ctx: TenantCtx, id: string, dto: SaveNoticeDto) {
    const found = await this.notices.findOne({ where: { id, ...masterScope(ctx) } });
    if (!found) throw AppException.notFound(RESPONSE_CODE.NOTICE_NOT_FOUND);
    Object.assign(found, dto);
    return this.notices.save(found);
  }

  async removeNotice(ctx: TenantCtx, id: string) {
    const found = await this.notices.findOne({ where: { id, ...masterScope(ctx) } });
    if (!found) throw AppException.notFound(RESPONSE_CODE.NOTICE_NOT_FOUND);
    await this.notices.remove(found);
    return { id };
  }

  /** 대시보드 실시간 공지 — 상단고정 우선 5건 */
  recentNotices(ctx: TenantCtx, limit = 5) {
    return this.notices.find({
      where: masterScope(ctx),
      order: { pinned: 'DESC', writtenAt: 'DESC' },
      take: limit,
      select: ['id', 'subject', 'writtenAt', 'pinned', 'target'],
    });
  }

  // ── 자료실 ────────────────────────────────────────────────────────────

  async listReferences(ctx: TenantCtx, q: ListReferencesQuery) {
    const base: Record<string, unknown> = { ...masterScope(ctx) };
    if (q.siteId) base.siteId = q.siteId;
    if (q.lineId) base.lineId = q.lineId;

    const where = q.keyword ? { ...base, subject: ILike(`%${q.keyword}%`) } : base;
    return toPage(
      await this.references.findAndCount({ where, order: { writtenAt: 'DESC' }, ...pageArgs(q) }),
      q,
    );
  }

  async getReference(ctx: TenantCtx, id: string) {
    const found = await this.references.findOne({ where: { id, ...masterScope(ctx) } });
    if (!found) throw AppException.notFound(RESPONSE_CODE.REFERENCE_NOT_FOUND);
    return found;
  }

  createReference(ctx: TenantCtx, dto: CreateReferenceDto) {
    return this.references.save(
      this.references.create({
        ...dto,
        writtenAt: dto.writtenAt ?? today(),
        tenantId: ctx.orgId,
        createdBy: ctx.userId,
      }),
    );
  }

  async updateReference(ctx: TenantCtx, id: string, dto: SaveReferenceDto) {
    const found = await this.references.findOne({ where: { id, ...masterScope(ctx) } });
    if (!found) throw AppException.notFound(RESPONSE_CODE.REFERENCE_NOT_FOUND);
    Object.assign(found, dto);
    return this.references.save(found);
  }

  async removeReference(ctx: TenantCtx, id: string) {
    const found = await this.references.findOne({ where: { id, ...masterScope(ctx) } });
    if (!found) throw AppException.notFound(RESPONSE_CODE.REFERENCE_NOT_FOUND);
    await this.references.remove(found);
    return { id };
  }

  // ── VOC ───────────────────────────────────────────────────────────────

  async listVocs(ctx: TenantCtx, q: ListVocsQuery) {
    const base: Record<string, unknown> = { ...masterScope(ctx) };
    if (q.status) base.status = q.status;
    if (q.category) base.category = q.category;
    if (q.siteId) base.siteId = q.siteId;

    const where = q.keyword ? { ...base, subject: ILike(`%${q.keyword}%`) } : base;
    return toPage(
      await this.vocs.findAndCount({ where, order: { createdAt: 'DESC' }, ...pageArgs(q) }),
      q,
    );
  }

  async getVoc(ctx: TenantCtx, id: string) {
    const voc = await this.vocs.findOne({ where: { id, ...masterScope(ctx) } });
    if (!voc) throw AppException.notFound(RESPONSE_CODE.VOC_NOT_FOUND);

    const comments = await this.comments.find({
      where: { vocId: id, ...masterScope(ctx) },
      order: { createdAt: 'ASC' },
    });
    return { ...voc, comments };
  }

  createVoc(ctx: TenantCtx, dto: CreateVocDto) {
    return this.vocs.save(
      this.vocs.create({ ...dto, status: 'new', tenantId: ctx.orgId, createdBy: ctx.userId }),
    );
  }

  /**
   * 답변 + 상태 변경을 한 트랜잭션에서.
   * 상태만 바꾸고 코멘트를 안 남기는 경로를 아예 만들지 않았다 — 그러면
   * "왜 종료됐는지 아무도 모르는" VOC가 쌓인다.
   */
  async replyVoc(ctx: TenantCtx, id: string, dto: ReplyVocDto) {
    const voc = await this.vocs.findOne({ where: { id, ...masterScope(ctx) } });
    if (!voc) throw AppException.notFound(RESPONSE_CODE.VOC_NOT_FOUND);

    return this.dataSource.transaction(async (manager) => {
      await manager.getRepository(VocComment).save(
        manager.getRepository(VocComment).create({
          tenantId: ctx.orgId,
          createdBy: ctx.userId,
          vocId: id,
          body: dto.body,
          statusChangedTo: dto.status ?? null,
        }),
      );
      if (dto.status && dto.status !== voc.status) {
        voc.status = dto.status;
        if (dto.status === 'closed' || dto.status === 'canceled') voc.closedAt = new Date();
        await manager.getRepository(Voc).save(voc);
      }
      return voc;
    });
  }

  async removeVoc(ctx: TenantCtx, id: string) {
    const found = await this.vocs.findOne({ where: { id, ...masterScope(ctx) } });
    if (!found) throw AppException.notFound(RESPONSE_CODE.VOC_NOT_FOUND);
    await this.vocs.remove(found);
    return { id };
  }
}
