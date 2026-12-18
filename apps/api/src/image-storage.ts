import { randomUUID } from 'node:crypto'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { check, fail } from './core'

const prefix = 'mayday/images/'
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const objectKey = new RegExp('^mayday/images/' + uuid + '\\.(jpg|png|webp)$')
const folder = process.env.UPLOAD_DIR || '.data/uploads'
const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const names = ['S3_ENDPOINT', 'S3_REGION', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const
let configured: { client: S3Client; bucket: string } | undefined

function useS3() {
 return process.env.VERCEL === '1' || names.some((name) => !!process.env[name]?.trim())
}

function storage() {
 if (configured) return configured
 const [endpoint, region, bucket, accessKeyId, secretAccessKey] = names.map((name) => process.env[name]?.trim())
 const pathStyle = process.env.S3_FORCE_PATH_STYLE?.trim().toLowerCase() ?? 'true'
 let url: URL | undefined
 try { if (endpoint) url = new URL(endpoint) } catch { /* Report below without leaking the input. */ }
 if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
     !url.pathname.replace(/\/$/, '').endsWith('/storage/v1/s3') ||
     !region || !bucket || !accessKeyId || !secretAccessKey || !['true', 'false'].includes(pathStyle)) {
  console.warn('image_storage configuration missing or invalid')
  fail(1007)
 }
 const client = new S3Client({
  endpoint: url.href, region, forcePathStyle: pathStyle === 'true',
  credentials: { accessKeyId, secretAccessKey },
  requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
  maxAttempts: 2,
 })
 configured = { client, bucket }
 return configured
}

export function checkImageKey(key: unknown): asserts key is string {
 check(typeof key === 'string' && (objectKey.test(key) || (/^[\w.-]+$/.test(key) && !key.startsWith('.'))), 9992)
}

export function newImageKey(mime: string) {
 if (!useS3()) return randomUUID()
 storage() // fail closed before taking a database lock if cloud configuration is incomplete
 return prefix + randomUUID() + '.' + extensions[mime]
}

function storageWarning(operation: string, error: unknown) {
 // Keep filenames, object keys, URLs, tokens and vendor error messages out of logs.
 const status = (error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode
 console.warn('image_storage', operation, Number.isInteger(status) ? status : 'transport')
}

export async function putImage(key: string, data: Buffer, mime: string) {
 checkImageKey(key)
 if (key.startsWith(prefix)) {
  const { client, bucket } = storage()
  try {
   await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: data, ContentType: mime }), { abortSignal: AbortSignal.timeout(12000) })
  } catch (error) {
   storageWarning('put', error)
   // The upload may have committed before a timeout; this key was uniquely allocated for this attempt.
   await removeImage(key)
   fail(1007)
  }
  return
 }
 try {
  await mkdir(folder, { recursive: true, mode: 0o700 })
  await writeFile(join(folder, key), data, { flag: 'wx', mode: 0o600 })
 } catch (error) {
  storageWarning('put_local', error)
  fail(1007)
 }
}

export async function getImage(key: string) {
 checkImageKey(key)
 if (!key.startsWith(prefix)) return readFile(join(folder, key)).catch(() => fail(9992))
 const { client, bucket } = storage()
 try {
  const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: AbortSignal.timeout(12000) })
  if (!result.Body) fail(9992)
  return Buffer.from(await result.Body.transformToByteArray())
 } catch (error) {
  if ((error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode === 404) fail(9992)
  storageWarning('get', error)
  fail(1007)
 }
}

export async function removeImage(key: string): Promise<boolean> {
 checkImageKey(key)
 if (!key.startsWith(prefix)) {
  try { await unlink(join(folder, key)); return true }
  catch (error) { return (error as NodeJS.ErrnoException).code === 'ENOENT' }
 }
 try {
  const { client, bucket } = storage()
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: AbortSignal.timeout(12000) })
  return true
 } catch (error) {
  storageWarning('delete', error)
  return false
 }
}
