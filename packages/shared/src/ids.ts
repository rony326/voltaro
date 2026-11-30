import { v7 } from 'uuid';

export type Id = string;
export const newId = (): Id => v7();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isId = (value: unknown): value is Id => typeof value === 'string' && UUID.test(value);
