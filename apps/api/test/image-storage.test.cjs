const assert = require('node:assert/strict')
const { test } = require('node:test')
const { spawnSync } = require('node:child_process')
const { mkdtemp, rm } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const {
  S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand,
} = require('@aws-sdk/client-s3')

const modulePath = require.resolve('../dist/image-storage.js')

test('on Vercel, incomplete S3 config rejects writes instead of falling back to local disk', () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('S3_')))
  const result = spawnSync(process.execPath, ['-e', `
    try { require(${JSON.stringify(modulePath)}).newImageKey('image/png'); process.exit(1); }
    catch (e) { if (e.code!==1007) process.exit(2); }
  `], { env: { ...env, VERCEL: '1' }, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
})

test('a private Supabase object uses S3 for put/get/delete; existing S3 keys still load', async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'mayday-storage-test-'))
  const previous = { ...process.env }
  Object.assign(process.env, {
    VERCEL: '1', S3_ENDPOINT: 'https://example.invalid/storage/v1/s3',
    S3_REGION: 'test-region', S3_BUCKET: 'private-images',
    S3_ACCESS_KEY_ID: 'test-only', S3_SECRET_ACCESS_KEY: 'test-only', UPLOAD_DIR: scratch,
  })
  const storage = require(modulePath)
  const originalSend = S3Client.prototype.send
  const contents = new Map()
  const seen = []
  let failWrite = false
  const notFound = () => Object.assign(new Error('does not exist'), { $metadata: { httpStatusCode: 404 } })
  S3Client.prototype.send = async function (command) {
    const { Bucket, Key, Body, ContentType } = command.input
    assert.equal(Bucket, 'private-images')
    seen.push(command.constructor.name)
    if (command instanceof PutObjectCommand) {
      assert.equal(ContentType, 'image/png')
      contents.set(Key, Buffer.from(Body))
      if (failWrite) throw new Error('simulated response loss')
      return {}
    }
    if (command instanceof GetObjectCommand) {
      const bytes = contents.get(Key)
      if (!bytes) throw notFound()
      return { Body: { transformToByteArray: async () => bytes } }
    }
    if (command instanceof DeleteObjectCommand) {
      contents.delete(Key)
      return {}
    }
    assert.fail('Unexpected S3 command')
  }
  try {
    const key = storage.newImageKey('image/png')
    const bytes = Buffer.from([1, 2, 3])
    assert.match(key, /^mayday\/images\/[a-f0-9-]{36}\.png$/)
    assert.throws(() => storage.checkImageKey('mayday/images/../../test.png'), { code: 9992 })
    await storage.putImage(key, bytes, 'image/png')
    assert.deepEqual(await storage.getImage(key), bytes)
    const legacyKey = 'mayday/images/abfef0be-6375-4621-913b-6c62ff41d631.jpg'
    contents.set(legacyKey, bytes)
    assert.deepEqual(await storage.getImage(legacyKey), bytes)
    assert.equal(await storage.removeImage(key), true)
    await assert.rejects(() => storage.getImage(key), { code: 9992 })
    assert.deepEqual(seen, ['PutObjectCommand', 'GetObjectCommand', 'GetObjectCommand', 'DeleteObjectCommand', 'GetObjectCommand'])

    failWrite = true
    const uncertainKey = storage.newImageKey('image/png')
    await assert.rejects(() => storage.putImage(uncertainKey, bytes, 'image/png'), { code: 1007 })
    assert.equal(contents.has(uncertainKey), false)
  } finally {
    S3Client.prototype.send = originalSend
    process.env = previous
    await rm(scratch, { recursive: true, force: true })
  }
})
