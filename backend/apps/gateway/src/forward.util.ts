import { HttpException, HttpStatus } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { lastValueFrom } from 'rxjs';
import type { AxiosRequestConfig } from 'axios';

/**
 * 다운스트림 서비스로 요청을 전달하고, 응답(또는 에러 응답)을 그대로 돌려준다.
 * 게이트웨이가 하는 일의 본질: 검증/주입 후 "전달(proxy)".
 */
export async function forward(
  http: HttpService,
  config: AxiosRequestConfig,
): Promise<any> {
  try {
    const res = await lastValueFrom(http.request(config));
    return res.data;
  } catch (err: any) {
    // 다운스트림이 4xx/5xx로 응답하면 그 상태·본문을 그대로 클라이언트에 전달
    if (err.response) {
      throw new HttpException(err.response.data, err.response.status);
    }
    // 다운스트림에 아예 닿지 못함 (서비스 다운 등)
    throw new HttpException(
      { message: '다운스트림 서비스에 연결할 수 없습니다.', detail: err.message },
      HttpStatus.BAD_GATEWAY,
    );
  }
}
