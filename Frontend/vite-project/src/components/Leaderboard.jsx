import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchLeaderboard } from './store'
import { Avatar, EmptyState, PageHeader, TierChip } from './ui'
import { Icon } from './Icons'
import { formatNumber } from './utils'

const PODIUM_ORDER = [1, 0, 2]
const PODIUM_COLORS = ['#FFC93C', '#D5DAF0', '#FFB98A']
const PAGE_SIZE = 20

export default function Leaderboard({ user }) {
  const [kind, setKind] = useState('global')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [board, setBoard] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState(null)
  const requestId = useRef(0)

  const loadBoard = useCallback(async () => {
    const request = ++requestId.current
    try {
      const result = await fetchLeaderboard(kind, { page, limit: PAGE_SIZE, query })
      if (request !== requestId.current) return
      setBoard(result)
      setError(null)
      setStatus('ready')
    } catch (loadError) {
      if (request !== requestId.current) return
      setBoard(null)
      setStatus('error')
      setError(loadError.message || 'Could not load the leaderboard from the server.')
    }
  }, [kind, page, query])

  useEffect(() => {
    const request = ++requestId.current
    let active = true
    fetchLeaderboard(kind, { page, limit: PAGE_SIZE, query })
      .then((result) => {
        if (!active || request !== requestId.current) return
        setBoard(result)
        setError(null)
        setStatus('ready')
      })
      .catch((loadError) => {
        if (!active || request !== requestId.current) return
        setBoard(null)
        setStatus('error')
        setError(loadError.message || 'Could not load the leaderboard from the server.')
      })
    return () => { active = false }
  }, [kind, page, query])
  const retryBoard = () => {
    setStatus('loading')
    setError(null)
    loadBoard()
  }
  const changeBoard = (nextKind) => {
    if (nextKind === kind) {
      retryBoard()
      return
    }
    setStatus('loading')
    setError(null)
    setKind(nextKind)
    setPage(1)
  }
  const changeQuery = (nextQuery) => {
    setStatus('loading')
    setError(null)
    setQuery(nextQuery)
    setPage(1)
  }
  const changePage = (nextPage) => {
    setStatus('loading')
    setError(null)
    setPage(nextPage)
  }

  const rows = board?.leaderboard || []
  const top = rows.slice(0, 3)
  const totalPages = board ? Math.max(1, Math.ceil(board.total / board.limit)) : 1

  return (
    <div className="stack">
      <PageHeader title="Leaderboard">
        {kind === 'global' ? 'All-time rankings by total XP earned.' : 'This week\'s rankings by XP earned since Monday. They reset every week.'}
      </PageHeader>

      <div className="board-controls">
        <div className="tabs tabs-inline" role="tablist" aria-label="Ranking period">
          <button type="button" role="tab" className="tab" aria-selected={kind === 'global'} onClick={() => changeBoard('global')}>
            <Icon name="globe" size={16} /> Global
          </button>
          <button type="button" role="tab" className="tab" aria-selected={kind === 'weekly'} onClick={() => changeBoard('weekly')}>
            <Icon name="clock" size={16} /> Weekly
          </button>
        </div>
        <div className="search">
          <Icon name="search" size={18} />
          <label htmlFor="board-search" className="sr-only">Search players</label>
          <input
            id="board-search"
            type="search"
            placeholder="Search players"
            value={query}
            onChange={(event) => changeQuery(event.target.value)}
          />
        </div>
      </div>

      {status === 'error' && (
        <section className="form-alert" role="alert">
          <span>Leaderboard data could not be loaded from the server: {error}</span>
          <button type="button" className="btn btn-primary btn-small" onClick={retryBoard}>Retry</button>
        </section>
      )}
      {status === 'loading' && <p className="panel-note" role="status">Loading leaderboard from the server…</p>}
      {status === 'ready' && board.userRank !== null && (
        <p className="my-rank" role="status">
          You are ranked <strong>#{board.userRank}</strong> {kind === 'global' ? 'overall' : 'this week'}.
        </p>
      )}

      {status === 'ready' && top.length === 3 && !query && page === 1 && (
        <ol className="podium" aria-label="Top three players">
          {PODIUM_ORDER.map((index) => {
            const player = top[index]
            return (
              <li key={player.id} className={`podium-spot podium-${player.rank}`}>
                <Avatar name={player.name} color={player.avatarColor} size={player.rank === 1 ? 72 : 58} />
                <strong>{player.name}{player.id === user.id && ' (you)'}</strong>
                <span>{formatNumber(player.xp)} XP</span>
                <div className="podium-block" style={{ background: PODIUM_COLORS[index] }}>
                  <span className="sr-only">Rank </span>{player.rank}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {status === 'ready' && rows.length === 0 ? (
        <EmptyState icon="search" title={query ? 'No players found' : 'No rankings yet'}>
          {query ? 'Try a different name.' : 'Players will appear here when the server has leaderboard data.'}
        </EmptyState>
      ) : status === 'ready' && (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">{kind === 'global' ? 'Global' : 'Weekly'} leaderboard</caption>
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Player</th>
                <th scope="col" className="col-hide">Tier</th>
                <th scope="col" className="col-hide num">Win rate</th>
                <th scope="col" className="num">XP</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((player) => (
                <tr key={player.id} className={player.id === user.id ? 'is-me' : ''} aria-current={player.id === user.id ? 'true' : undefined}>
                  <td><span className={`rank-badge rank-${player.rank <= 3 ? player.rank : 'n'}`}>{player.rank}</span></td>
                  <td>
                    <span className="player-cell">
                      <Avatar name={player.name} color={player.avatarColor} size={34} />
                      <span>{player.name}{player.id === user.id && <em className="you-tag">You</em>}</span>
                    </span>
                  </td>
                  <td className="col-hide"><TierChip xp={player.allTimeXp ?? player.xp} /></td>
                  <td className="col-hide num">{player.winRate}%</td>
                  <td className="num"><strong>{formatNumber(player.xp)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {status === 'ready' && board.total > PAGE_SIZE && (
        <nav className="board-pagination" aria-label="Leaderboard pages">
          <button type="button" className="btn btn-small" disabled={page <= 1} onClick={() => changePage(page - 1)}>Previous</button>
          <span>Page {page} of {totalPages}</span>
          <button type="button" className="btn btn-small" disabled={page >= totalPages} onClick={() => changePage(page + 1)}>Next</button>
        </nav>
      )}
    </div>
  )
}
