import { describe, expect, it } from 'vitest'
import { membersForPublicApi } from './content-db'

const member = {
  id: 'm1',
  type: 'Stakeholder',
  company_name: 'Acme',
  stakeholder_group: 'Excavator',
  term: '2025-2026',
  contact_person: 'Pat',
  active: 1,
}

const directors = (rows: Record<string, unknown>[], seats: { name: string; member_id: string | null }[]) =>
  membersForPublicApi(rows, seats).filter((row) => row.Type === 'Director')

describe('board seats in the public members list', () => {
  it('uses the seat name, not the industry group', () => {
    const [row] = directors([member], [{ name: 'Northern Nevada Representative', member_id: 'm1' }])
    expect(row['Stakeholder Group']).toBe('Northern Nevada Representative')
    expect(row['Company Name']).toBe('Acme')
  })

  it('shows Vacant for an empty seat or a holder who is not listed', () => {
    const rows = directors([member], [{ name: 'Gas', member_id: null }, { name: 'Water', member_id: 'inactive' }])
    expect(rows.map((row) => row['Company Name'])).toEqual(['Vacant', 'Vacant'])
    expect(rows[0].Term).toBe('')
  })
})
