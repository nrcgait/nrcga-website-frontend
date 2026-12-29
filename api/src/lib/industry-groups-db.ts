export type IndustryGroup = { id: string; name: string; member_count: number }

export async function listIndustryGroups(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT g.id, g.name,
         (SELECT COUNT(*) FROM members m WHERE m.stakeholder_group = g.name COLLATE NOCASE) AS member_count
       FROM industry_groups g ORDER BY g.name`,
    )
    .all<IndustryGroup>()
  return results ?? []
}

/** Creates (no id) or renames a group. Returns a message to show the user if it can't be saved. */
export async function saveIndustryGroup(db: D1Database, input: { id?: string; name: string }): Promise<string | undefined> {
  const name = input.name.trim()
  if (!name) return 'Group name is required.'

  const groups = await listIndustryGroups(db)
  if (groups.some((g) => g.id !== input.id && g.name.toLowerCase() === name.toLowerCase())) {
    return `A group named “${name}” already exists.`
  }

  if (!input.id) {
    await db.prepare('INSERT INTO industry_groups (id, name) VALUES (?, ?)').bind(crypto.randomUUID(), name).run()
    return undefined
  }

  const current = groups.find((g) => g.id === input.id)
  if (!current) return 'That group no longer exists.'
  // Companies store the group name, so a rename has to carry over to them.
  await db.batch([
    db
      .prepare(`UPDATE members SET stakeholder_group = ?, updated_at = datetime('now') WHERE stakeholder_group = ? COLLATE NOCASE`)
      .bind(name, current.name),
    db.prepare('UPDATE industry_groups SET name = ? WHERE id = ?').bind(name, input.id),
  ])
  return undefined
}

export async function deleteIndustryGroup(db: D1Database, id: string): Promise<string | undefined> {
  const group = (await listIndustryGroups(db)).find((g) => g.id === id)
  if (!group) return undefined
  if (group.member_count > 0) {
    return `${group.member_count} member(s) are still in “${group.name}”. Move them to another group first.`
  }
  await db.prepare('DELETE FROM industry_groups WHERE id = ?').bind(id).run()
  return undefined
}
