import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  CreateTableCommand,
  DeleteItemCommand,
  DeleteTableCommand,
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
} from '@aws-sdk/client-dynamodb';

const endpoint = process.env.AWS_ENDPOINT_URL ?? 'http://localhost:4566';
const region = process.env.AWS_REGION ?? 'us-east-1';
const credentials = {
  accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? 'test',
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? 'test',
};

const dynamo = new DynamoDBClient({ endpoint, region, credentials });

// Nombre único por corrida (evita ResourceInUseException con forks/retries).
const tableName = `floci-dynamodb-smoke-${randomUUID()}`;
const key = { pk: { S: 'smoke-item' } };

describe('DynamoDB smoke contra Floci', () => {
  afterAll(async () => {
    try {
      await dynamo.send(new DeleteTableCommand({ TableName: tableName }));
    } catch (error) {
      if (error?.name !== 'ResourceNotFoundException') throw error;
    }
    dynamo.destroy();
  });

  it('crea tabla, inserta/lee/borra un ítem', async () => {
    await dynamo.send(
      new CreateTableCommand({
        TableName: tableName,
        AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }],
        KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }],
        BillingMode: 'PAY_PER_REQUEST',
      })
    );

    await dynamo.send(
      new PutItemCommand({
        TableName: tableName,
        Item: {
          ...key,
          message: { S: 'Hola desde Floci DynamoDB' },
        },
      })
    );

    const response = await dynamo.send(
      new GetItemCommand({ TableName: tableName, Key: key })
    );
    expect(response.Item?.message?.S).toBe('Hola desde Floci DynamoDB');

    await dynamo.send(
      new DeleteItemCommand({ TableName: tableName, Key: key })
    );
  });
});
