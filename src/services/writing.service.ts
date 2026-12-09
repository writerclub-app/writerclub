
import { db } from '@/db'
import { unpublishWritingFromAPI } from '@/services/api.service'
import { slugify } from '@/utils/slugify'
import type { Writing, WritingCreate, WritingUpdate } from '@/types/writing'

export async function getWriting(id: string): Promise<Writing | undefined> {
  return db.writings.get(id)
}

export async function createWriting(data: Omit<WritingCreate, 'slug'>): Promise<Writing> {
  const now = new Date()
  const writing: Writing = {
    id: crypto.randomUUID(),
    slug: slugify(data.title) || crypto.randomUUID().slice(0, 8),
    createdAt: now,
    updatedAt: now,
    ...data,
    contentWarnings: data.contentWarnings ?? [],
  }
  await db.writings.add(writing)
  return writing
}

export async function updateWriting(id: string, data: Omit<WritingUpdate, 'updatedAt'>): Promise<void> {
  const patch: WritingUpdate = { ...data, updatedAt: new Date() }
  if (data.title !== undefined) {
    patch.slug = slugify(data.title) || id.slice(0, 8)
  }
  await db.writings.update(id, patch)
}

/**
 * Deletes a writing from the cloud copy (D1) first and then from the local Dexie.
 * If the cloud call fails the error is thrown and nothing is deleted locally —
 * otherwise `useSyncBackup` would restore the writing on the next app open and a
 * public writing would stay online.
 */
export async function deleteWriting(id: string, authId: string): Promise<void> {
  await unpublishWritingFromAPI(authId, id)
  await db.writings.delete(id)
}
