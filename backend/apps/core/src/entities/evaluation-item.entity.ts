import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';
import { decimalColumn } from './numeric.transformer';

/**
 * 평가표의 **항목** — 진단 등록 4단계에서 고르는 실제 지적/우수 사유.
 * "안전모 미착용", "위험상황 발생 시 안전확보권(작업중지권) 행사" 같은 한 줄.
 *
 * ⚠️ **배점은 소수다** (원본 `/admin/evaluation/view/17`에서 확인: 0.1 / 0.15 / 0.2 / 0.25).
 * 앞서 이 값을 `int`로 잡았다가 전부 0으로 반올림되는 버그를 만들 뻔했다.
 * `numeric(5,2)`로 저장하고 JS number로 읽는다(decimalColumn) — pg 드라이버는
 * numeric을 **문자열**로 돌려주기 때문에 변환기를 붙이지 않으면 `0.2 * 3 = "0.20.20.2"`가 된다.
 */
@Entity('evaluation_items')
@Index(['tenantId', 'classId', 'no'])
export class EvaluationItem extends TenantBaseEntity {
  @Column({ type: 'uuid' })
  evaluationId: string;

  @Column({ type: 'uuid' })
  classId: string;

  /** 표 안의 문항 번호 (1~40) */
  @Column({ type: 'int' })
  no: number;

  /** 내용 (원본 `category_nm`) */
  @Column()
  name: string;

  /** 상세내용 (원본 `category_nm_detail`) */
  @Column({ type: 'varchar', nullable: true })
  detail: string | null;

  /** 배점 — 0.1~0.25 같은 소수. 반올림 금지. */
  @Column(decimalColumn(5, 2))
  point: number;

  @Column({ default: true })
  active: boolean;
}
