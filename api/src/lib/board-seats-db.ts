export type BoardSeat = {
  id: string
  name: string
  member_id: string | null
  holder_name: string | null
  holder_active: number | null
}

export async function listBoardSeats(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT s.id, s.name, s.member_id, m.company_name AS holder_name, m.active AS holder_active
       FROM board_seats s LEFT JOIN members m ON m.id = s.member_id
       ORDER BY s.name`,
    )
    .all<BoardSeat>()
  return results ?? []
}

export async function getSeatForMember(db: D1Database, memberId: string) {
  return db.prepare('SELECT id, name FROM board_seats WHERE member_id = ?').bind(memberId).first<{
    id: string
    name: string
  }>()
}

/** Creates (no id) or updates a seat. Returns a message to show the user if it can't be saved. */
export async function saveBoardSeat(
  db: D1Database,
  input: { id?: string; name: string; memberId: string | null },
): Promise<string | undefined> {
  const name = input.name.trim()
  if (!name) return 'Seat name is required.'

  const seats = await listBoardSeats(db)
  const others = seats.filter((seat) => seat.id !== input.id)
  if (others.some((seat) => seat.name.toLowerCase() === name.toLowerCase())) {
    return `A seat named “${name}” already exists.`
  }

  if (input.memberId) {
    const taken = others.find((seat) => seat.member_id === input.memberId)
    if (taken) return `${taken.holder_name} already holds the ${taken.name} seat. Set that seat to Vacant first.`
    const member = await db
      .prepare(`SELECT id FROM members WHERE id = ? AND type = 'Stakeholder'`)
      .bind(input.memberId)
      .first()
    if (!member) return 'Only stakeholder members can hold a board seat.'
  }

  if (input.id) {
    await db
      .prepare(`UPDATE board_seats SET name = ?, member_id = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(name, input.memberId, input.id)
      .run()
  } else {
    await db
      .prepare('INSERT INTO board_seats (id, name, member_id) VALUES (?, ?, ?)')
      .bind(crypto.randomUUID(), name, input.memberId)
      .run()
  }
  return undefined
}

export async function deleteBoardSeat(db: D1Database, id: string) {
  await db.prepare('DELETE FROM board_seats WHERE id = ?').bind(id).run()
}

export async function vacateSeatForMember(db: D1Database, memberId: string) {
  await db
    .prepare(`UPDATE board_seats SET member_id = NULL, updated_at = datetime('now') WHERE member_id = ?`)
    .bind(memberId)
    .run()
}
