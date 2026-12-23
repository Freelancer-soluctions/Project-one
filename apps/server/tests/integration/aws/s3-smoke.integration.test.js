import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

const endpoint = process.env.AWS_ENDPOINT_URL ?? 'http://localhost:4566';
const region = process.env.AWS_REGION ?? 'us-east-1';
const credentials = {
  accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? 'test',
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? 'test',
};

// `forcePathStyle: true`: Floci requiere path-style (`/bucket/key`), no
// virtual-hosted contra localhost:4566.
const s3 = new S3Client({
  endpoint,
  region,
  credentials,
  forcePathStyle: true,
});

// Nombre único por corrida (evita BucketAlreadyOwnedByYou con forks/retries).
const bucketName = `floci-s3-smoke-${randomUUID()}`;
const key = 'smoke/hello.txt';
const content = 'Hola desde Floci S3';

describe('S3 smoke contra Floci', () => {
  afterAll(async () => {
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: bucketName, Key: key }));
    } catch {
      // Si el test falló antes de crear el bucket no hay objeto que borrar.
    }
    try {
      await s3.send(new DeleteBucketCommand({ Bucket: bucketName }));
    } catch (error) {
      if (error?.name !== 'NoSuchBucket') throw error;
    }
    s3.destroy();
  });

  it('crea bucket, sube/lee/borra un objeto', async () => {
    await s3.send(new CreateBucketCommand({ Bucket: bucketName }));

    await s3.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: content,
        ContentType: 'text/plain',
      })
    );

    const response = await s3.send(
      new GetObjectCommand({ Bucket: bucketName, Key: key })
    );
    expect(await response.Body.transformToString()).toBe(content);

    await s3.send(new DeleteObjectCommand({ Bucket: bucketName, Key: key }));
  });
});
