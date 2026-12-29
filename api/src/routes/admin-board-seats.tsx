import type { Context, Hono } from 'hono'
import type { Env } from '../env'
import { canManageMembers } from '../config/roles'
import { escapeHtml, type AdminContext } from '../lib/admin-context'
import { deleteBoardSeat, listBoardSeats, saveBoardSeat, type BoardSeat } from '../lib/board-seats-db'
import { listStakeholderMembers } from '../lib/content-db'
import { deleteIndustryGroup, listIndustryGroups, saveIndustryGroup } from '../lib/industry-groups-db'
import { AdminShell } from '../views/AdminShell'

type Member = { id: string; company_name: string }

function HolderSelect({ seat, seats, members }: { seat?: BoardSeat; seats: BoardSeat[]; members: Member[] }) {
  return (
    <select name="member_id" aria-label="Holder">
      <option value="">Vacant</option>
      {members.map((member) => {
        const other = seats.find((s) => s.member_id === member.id && s.id !== seat?.id)
        return (
          <option value={member.id} selected={seat?.member_id === member.id} disabled={Boolean(other)}>
            {member.company_name}
            {other ? ` (holds ${other.name})` : ''}
          </option>
        )
      })}
    </select>
  )
}

type RequireAdmin = (c: Context<{ Bindings: Env }>) => Promise<AdminContext | null>

export function registerAdminBoardSeatRoutes(app: Hono<{ Bindings: Env }>, requireAdmin: RequireAdmin) {
  const handler = async (c: Context<{ Bindings: Env }>) => {
    const ctx = await requireAdmin(c)
    if (!ctx || !canManageMembers(ctx.user.role)) return c.redirect('/admin/login', 303)

    let error: string | undefined
    if (c.req.method === 'POST') {
      const body = await c.req.parseBody()
      const id = String(body.id ?? '') || undefined
      if (body._action === 'delete' && id) {
        await deleteBoardSeat(c.env.DB, id)
      } else {
        error = await saveBoardSeat(c.env.DB, {
          id,
          name: String(body.name ?? ''),
          memberId: String(body.member_id ?? '') || null,
        })
      }
      if (!error) return c.redirect('/admin/board-seats', 303)
    }

    const seats = await listBoardSeats(c.env.DB)
    const members = (await listStakeholderMembers(c.env.DB)) as unknown as Member[]

    return c.html(
      <AdminShell ctx={ctx} title="Board seats" activePath="/admin/board-seats" publicSiteOrigin={c.env.PUBLIC_SITE_ORIGIN}>
        {error ? <div class="error">{escapeHtml(error)}</div> : null}
        <p class="muted">
          Each seat has one company or is Vacant, and a company can hold only one seat. Changes appear in the NRCGA
          Directors list on the public site. A director’s term is set on their member record.
        </p>
        {seats.map((seat) => (
          <form method="post" class="admin-form">
            <input type="hidden" name="id" value={seat.id} />
            <label>Seat name</label>
            <input name="name" required value={seat.name} />
            <label>Held by</label>
            <HolderSelect seat={seat} seats={seats} members={members} />
            {seat.member_id && seat.holder_active === 0 ? (
              <p class="muted">This company is inactive, so the public site shows this seat as Vacant.</p>
            ) : null}
            <div class="admin-actions">
              <button class="btn btn-primary" type="submit">
                Save
              </button>
              <button
                class="btn btn-danger"
                type="submit"
                name="_action"
                value="delete"
                onclick="return confirm('Remove this seat from the board?')"
              >
                Remove seat
              </button>
            </div>
          </form>
        ))}
        <h3>Add a seat</h3>
        <form method="post" class="admin-form">
          <label>Seat name</label>
          <input name="name" required />
          <label>Held by</label>
          <HolderSelect seats={seats} members={members} />
          <div class="admin-actions">
            <button class="btn btn-primary" type="submit">
              Add seat
            </button>
          </div>
        </form>
      </AdminShell>,
    )
  }
  app.get('/admin/board-seats', handler)
  app.post('/admin/board-seats', handler)

  const groupsHandler = async (c: Context<{ Bindings: Env }>) => {
    const ctx = await requireAdmin(c)
    if (!ctx || !canManageMembers(ctx.user.role)) return c.redirect('/admin/login', 303)

    let error: string | undefined
    if (c.req.method === 'POST') {
      const body = await c.req.parseBody()
      const id = String(body.id ?? '') || undefined
      error =
        body._action === 'delete' && id
          ? await deleteIndustryGroup(c.env.DB, id)
          : await saveIndustryGroup(c.env.DB, { id, name: String(body.name ?? '') })
      if (!error) return c.redirect('/admin/industry-groups', 303)
    }

    const groups = await listIndustryGroups(c.env.DB)

    return c.html(
      <AdminShell ctx={ctx} title="Industry groups" activePath="/admin/industry-groups" publicSiteOrigin={c.env.PUBLIC_SITE_ORIGIN}>
        {error ? <div class="error">{escapeHtml(error)}</div> : null}
        <p class="muted">
          These are the choices for a stakeholder member’s industry. Renaming one updates every company in it. A group can
          only be removed once no companies are in it. Board seats are managed separately.
        </p>
        {groups.map((group) => (
          <form method="post" class="admin-form">
            <input type="hidden" name="id" value={group.id} />
            <label>Group name ({group.member_count} members)</label>
            <input name="name" required value={group.name} />
            <div class="admin-actions">
              <button class="btn btn-primary" type="submit">
                Save
              </button>
              {group.member_count === 0 ? (
                <button
                  class="btn btn-danger"
                  type="submit"
                  name="_action"
                  value="delete"
                  onclick="return confirm('Remove this group?')"
                >
                  Remove group
                </button>
              ) : null}
            </div>
          </form>
        ))}
        <h3>Add a group</h3>
        <form method="post" class="admin-form">
          <label>Group name</label>
          <input name="name" required />
          <div class="admin-actions">
            <button class="btn btn-primary" type="submit">
              Add group
            </button>
          </div>
        </form>
      </AdminShell>,
    )
  }
  app.get('/admin/industry-groups', groupsHandler)
  app.post('/admin/industry-groups', groupsHandler)
}
