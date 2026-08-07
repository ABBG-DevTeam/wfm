import {
  CopyObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { HttpStatus, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { AppException } from '../app-exception';
import { RESPONSE_CODE } from '../i18n/response-code';

/**
 * ── 파일 저장소 (S3 호환) ─────────────────────────────────────────────────
 * 안전관리에서 파일은 부가 기능이 아니다 — 점검 사진, 아차사고 현장 사진,
 * 작업허가서·위험성평가표 같은 안전서류가 증빙의 핵심이다.
 *
 * **presigned URL 방식**을 쓴다: 파일 바이트가 우리 서버를 거치지 않는다.
 *  1) 클라이언트가 `GET /files/upload-url` → 업로드 전용 임시 URL + objectKey 수령
 *  2) 클라이언트가 그 URL로 **스토리지에 직접** PUT
 *  3) 등록 API에 objectKey만 넘김 → 서버가 temp → 영구 버킷으로 이동(commit)
 *
 * 서버가 대용량 업로드를 중계하지 않으므로 메모리·타임아웃 문제가 없고,
 * 2단계에서 실패한 파일은 temp 버킷에 남아 수명주기 규칙으로 자동 청소된다
 * (= 등록 안 된 고아 파일이 영구 버킷을 오염시키지 않는다).
 *
 * S3_* 환경변수가 없으면 **비활성 상태**로 뜨고, 호출 시에만 명확한 에러를 낸다
 * — 파일을 안 쓰는 환경에서 부팅이 막히면 안 되기 때문.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Injectable()
export class FileService implements OnModuleInit {
  private readonly logger = new Logger(FileService.name);
  private client: S3Client | null = null;
  private bucket = '';
  private tempBucket = '';
  private prefix = '';
  private publicBaseUrl = '';

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    const accessKeyId = this.config.get<string>('S3_ACCESS_KEY_ID');
    const secretAccessKey = this.config.get<string>('S3_SECRET_ACCESS_KEY');
    this.bucket = this.config.get<string>('S3_BUCKET', '');
    this.tempBucket = this.config.get<string>('S3_TEMP_BUCKET', this.bucket);
    this.prefix = this.config.get<string>('S3_PREFIX', 'wfm');
    this.publicBaseUrl = this.config.get<string>('S3_PUBLIC_BASE_URL', '');

    if (!accessKeyId || !secretAccessKey || !this.bucket) {
      this.logger.warn('S3 설정이 없어 파일 저장소가 비활성 상태입니다 (.env의 S3_* 참고).');
      return;
    }

    this.client = new S3Client({
      // 엔드포인트를 env로 받는다 — AWS S3 / NCloud / MinIO 어디든 같은 코드로 붙는다.
      endpoint: this.config.get<string>('S3_ENDPOINT') || undefined,
      region: this.config.get<string>('S3_REGION', 'kr-standard'),
      forcePathStyle: this.config.get<string>('S3_FORCE_PATH_STYLE') === 'true', // MinIO용
      credentials: { accessKeyId, secretAccessKey },
    });
    this.logger.log(`파일 저장소 활성 (bucket=${this.bucket}, temp=${this.tempBucket})`);
  }

  get enabled(): boolean {
    return this.client !== null;
  }

  /**
   * 업로드용 presigned URL 발급.
   * objectKey는 서버가 정한다 — 클라이언트가 경로를 정하면 남의 파일을 덮어쓸 수 있다.
   *
   * @param category 용도별 폴더 (예: inspection, near-miss, document)
   * @param extension 확장자 (jpg, png, pdf …)
   */
  async createUploadUrl(category: string, extension: string, expiresIn = 300) {
    const s3 = this.require();
    const safeCategory = category.replace(/[^a-zA-Z0-9_-]/g, '') || 'etc';
    const safeExt = extension.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
    const objectKey = `${this.prefix}/${safeCategory}/${datePath()}/${randomUUID()}.${safeExt}`;

    try {
      const uploadUrl = await getSignedUrl(
        s3,
        new PutObjectCommand({ Bucket: this.tempBucket, Key: objectKey }),
        { expiresIn },
      );
      return { uploadUrl, objectKey, expiresIn };
    } catch (e: any) {
      this.logger.error(`presigned URL 발급 실패: ${objectKey}`, e?.stack);
      throw new AppException(RESPONSE_CODE.FILE_UPLOAD_FAILED, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /** 조회용 presigned URL — 비공개 버킷의 파일을 한시적으로 열어 준다. */
  async createDownloadUrl(objectKey: string, expiresIn = 300) {
    const s3 = this.require();
    try {
      const downloadUrl = await getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: this.bucket, Key: objectKey }),
        { expiresIn },
      );
      return { downloadUrl, objectKey, expiresIn };
    } catch (e: any) {
      this.logger.error(`다운로드 URL 발급 실패: ${objectKey}`, e?.stack);
      throw new AppException(RESPONSE_CODE.FILE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
  }

  /** 공개 버킷을 쓸 때의 정적 URL. 미설정이면 null (그때는 presigned 다운로드를 쓴다). */
  publicUrl(objectKey: string): string | null {
    return this.publicBaseUrl ? `${this.publicBaseUrl.replace(/\/$/, '')}/${objectKey}` : null;
  }

  /**
   * temp → 영구 버킷으로 확정(commit). 등록 API가 저장 직전에 호출한다.
   * 여러 파일 중 하나라도 실패하면 이미 옮긴 것들을 되돌린다(부분 성공 방지).
   */
  async commit(objectKeys: string[]): Promise<void> {
    if (objectKeys.length === 0) return;
    const s3 = this.require();
    if (this.tempBucket === this.bucket) return; // 단일 버킷 운영이면 이동할 필요가 없다

    const moved: string[] = [];
    try {
      for (const key of objectKeys) {
        await s3.send(
          new CopyObjectCommand({
            Bucket: this.bucket,
            CopySource: `${this.tempBucket}/${key}`,
            Key: key,
          }),
        );
        await s3.send(new DeleteObjectCommand({ Bucket: this.tempBucket, Key: key }));
        moved.push(key);
      }
    } catch (e: any) {
      this.logger.error(`파일 확정 실패, 롤백 ${moved.length}건`, e?.stack);
      await this.remove(moved).catch(() => undefined);
      throw new AppException(RESPONSE_CODE.FILE_UPLOAD_FAILED, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /** 영구 버킷에서 삭제. */
  async remove(objectKeys: string[]): Promise<void> {
    if (objectKeys.length === 0) return;
    const s3 = this.require();
    try {
      await s3.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: objectKeys.map((Key) => ({ Key })), Quiet: true },
        }),
      );
    } catch (e: any) {
      this.logger.error(`파일 삭제 실패: ${objectKeys.join(', ')}`, e?.stack);
      throw new AppException(RESPONSE_CODE.FILE_DELETE_FAILED, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  private require(): S3Client {
    if (!this.client) {
      throw new AppException(
        RESPONSE_CODE.FILE_STORAGE_NOT_CONFIGURED,
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return this.client;
  }
}

/** yyyy/MM/dd — 버킷 한 폴더에 파일이 무한정 쌓이지 않게 날짜로 쪼갠다. */
function datePath(): string {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}/${mm}/${dd}`;
}
