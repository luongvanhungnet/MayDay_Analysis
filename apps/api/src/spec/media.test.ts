import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { afterEach, expect, it, vi } from 'vitest';
import type { PrismaService } from '../common/prisma.service';
import type { NativeService } from '../native/native.service';
import { Media } from './media';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it('denies image content to a doctor outside the assigned record', async () => {
  const detail = vi.fn().mockResolvedValue({ ma_ho_so: 7n });
  const findFirst = vi.fn().mockResolvedValue({ ma_bac_si: 42n });
  const media = new Media(
    { detail } as unknown as NativeService,
    { phienkham: { findFirst } } as unknown as PrismaService,
  );
  await expect(media.content({ accountId: '5', personId: '6', role: 'bac_si' }, '9'))
    .rejects.toMatchObject({ code: 3105 });
  expect(findFirst).toHaveBeenCalledWith({
    where: { ma_ho_so: 7n },
    orderBy: [{ lan_kham_thu: 'desc' }, { ma_phien_kham: 'desc' }],
    select: { ma_bac_si: true },
  });
});

it('uploads an image to private S3 and retrieves it through attachment authorization', async () => {
  vi.stubEnv('S3_ENDPOINT', 'https://fixture.storage.supabase.co/storage/v1/s3');
  vi.stubEnv('S3_REGION', 'ap-southeast-1');
  vi.stubEnv('S3_BUCKET', 'fixture-images');
  vi.stubEnv('S3_ACCESS_KEY_ID', 'fixture-key');
  vi.stubEnv('S3_SECRET_ACCESS_KEY', 'fixture-secret');
  vi.stubEnv('S3_FORCE_PATH_STYLE', 'true');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');
  const send = vi.spyOn(S3Client.prototype, 'send').mockImplementation(async (command) => {
    if (command instanceof GetObjectCommand) {
      return { Body: { transformToByteArray: async () => png } };
    }
    return {};
  });
  const create = vi.fn(async ({ data }) => ({ ...data, ma_tep_dinh_kem: 9n }));
  const detail = vi.fn();
  const media = new Media(
    { detail } as unknown as NativeService,
    { tepdinhkem: { create } } as unknown as PrismaService,
  );
  const actor = { accountId: '4', personId: '6', role: 'benh_nhan' };
  const uploaded = await media.upload(actor, { medical_record_id: '7' }, {
    originalname: 'test.png', mimetype: 'image/png', buffer: png,
  });
  expect(detail).toHaveBeenCalledWith(actor, 'hosobenhan', '{"ma_ho_so":"7"}');
  const stored = create.mock.calls[0][0].data;
  const put = send.mock.calls[0]?.[0];
  expect(put).toBeInstanceOf(PutObjectCommand);
  expect(put).toMatchObject({
    input: { Bucket: 'fixture-images', Key: stored.duong_dan_luu_tru, Body: png, ContentType: 'image/png' },
  });
  expect(uploaded.url).toBe('/api/v1/image-attachments/9/content');
  expect(uploaded).not.toHaveProperty('duong_dan_luu_tru');

  detail.mockResolvedValue(stored);
  expect(await media.content(actor, '9')).toEqual({ buffer: png, mime: 'image/png', name: 'test.png' });
  expect(detail).toHaveBeenLastCalledWith(actor, 'tepdinhkem', '{"ma_tep_dinh_kem":"9"}');
  expect(send.mock.calls[1][0]).toBeInstanceOf(GetObjectCommand);
  expect(send.mock.calls[1][0]).toMatchObject({
    input: { Bucket: 'fixture-images', Key: stored.duong_dan_luu_tru },
  });
});
