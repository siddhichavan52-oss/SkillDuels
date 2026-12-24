import { useCallback, useEffect, useState } from 'react'
import { BADGES, tierProgress } from './data'
import { canPlay, fetchLeaderboard, loadPlayerData, loadRecommendations, useStore } from './store'
import { Avatar, EmptyState, ProgressBar, TierChip } from './ui'
import { Icon } from './Icons'
import { effectiveStreak, formatNumber, timeAgo, winRate } from './utils'

export default function Dashboard({ user, navigate }) {
  const {
    data,
    recommendations,
    recommendationsStatus,
    recommendationsError,
    categoriesStatus,
    serverUser,
    serverUserStatus,
    serverUserError,
    myRanks,
    myRanksStatus,
    myRanksError,
    matchHistory,
    matchHistoryStatus,
    matchHistoryError,
  } = useStore()
  const [weeklyLeaderboard, setWeeklyLeaderboard] = useState(null)
  const [weeklyStatus, setWeeklyStatus] = useState('loading')
  const [weeklyError, setWeeklyError] = useState(null)
  const loadWeeklyLeaderboard = useCallback(async () => {
    try {
      const result = await fetchLeaderboard('weekly', { limit: 5 })
      setWeeklyLeaderboard(result)
      setWeeklyError(null)
      setWeeklyStatus('ready')
    } catch (error) {
      setWeeklyLeaderboard(null)
      setWeeklyStatus('error')
      setWeeklyError(error.message || 'Could not load the weekly leaderboard.')
    }
  }, [])
  useEffect(() => {
    let active = true
    loadPlayerData(user.id)
    loadRecommendations(user.id)
    fetchLeaderboard('weekly', { limit: 5 })
      .then((result) => {
        if (!active) return
        setWeeklyLeaderboard(result)
        setWeeklyError(null)
        setWeeklyStatus('ready')
      })
      .catch((error) => {
        if (!active) return
        setWeeklyLeaderboard(null)
        setWeeklyStatus('error')
        setWeeklyError(error.message || 'Could not load the weekly leaderboard.')
      })
    return () => { active = false }
  }, [user.id])
  const retryHome = () => {
    loadPlayerData(user.id)
    setWeeklyStatus('loading')
    setWeeklyError(null)
    loadWeeklyLeaderboard()
  }
  const statsReady = serverUserStatus === 'ready' && !!serverUser
  const prog = statsReady ? tierProgress(serverUser.xp) : null
  const streak = statsReady ? effectiveStreak(serverUser) : null
  const firstName = user.name.split(' ')[0]
  const catName = (id) => data.categories.find((c) => c.id === id)?.name || 'Removed category'
  const homeError = serverUserError || myRanksError || matchHistoryError || weeklyError

  return (
    <div className="stack">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title" className="hero-title">Ready for a duel, {firstName}?</h1>
          <p>
            {!statsReady
              ? serverUserStatus === 'error'
                ? 'Your server stats could not be loaded. Retry to see your current progress.'
                : 'Loading your server stats…'
              : serverUser.matches === 0
              ? 'Pick a category and play your first match. Every correct answer earns XP, and quicker answers earn more.'
              : prog.next
                ? `You are ${formatNumber(prog.remaining)} XP away from ${prog.next.name}. One good duel could close that gap.`
                : 'You have reached the top tier. Defend your place on the leaderboard.'}
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-gold btn-lg" onClick={() => navigate('/play')}>
              <Icon name="swords" size={20} /> Find a match
            </button>
            <button type="button" className="btn btn-light btn-lg" onClick={() => navigate('/leaderboard')}>
              <Icon name="trophy" size={20} /> See the rankings
            </button>
          </div>
        </div>

        <div className="hero-standing">
          {statsReady ? (
            <>
              <div className="hero-tier">
                <TierChip tier={prog.current} />
                <span className="hero-xp"><strong>{formatNumber(serverUser.xp)}</strong> XP</span>
              </div>
              <ProgressBar pct={prog.pct} label={prog.next ? `Progress to ${prog.next.name}` : 'Top tier reached'} tone="gold" />
              <p className="hero-next">{prog.next ? `${prog.pct}% of the way to ${prog.next.name}` : 'Grandmaster reached'}</p>
            </>
          ) : <p className="panel-note" role="status">{serverUserStatus === 'error' ? 'Progress is unavailable.' : 'Loading your progress…'}</p>}
        </div>
      </section>

      {homeError && (
        <section className="form-alert" role="alert">
          <span>Your Home data could not be loaded from the server: {homeError}</span>
          <button type="button" className="btn btn-primary btn-small" onClick={retryHome}>Retry</button>
        </section>
      )}

      <section className="stats" aria-label="Your stats">
        <div className="stat">
          <span className="stat-icon stat-gold"><Icon name="bolt" size={20} /></span>
          <strong>{statsReady ? formatNumber(serverUser.xp) : '—'}</strong>
          <span>Total XP</span>
        </div>
        <div className="stat">
          <span className="stat-icon stat-you"><Icon name="trophy" size={20} /></span>
          <strong>#{myRanksStatus === 'ready' ? myRanks?.globalRank ?? '—' : '—'}</strong>
          <span>Global rank</span>
        </div>
        <div className="stat">
          <span className="stat-icon stat-win"><Icon name="target" size={20} /></span>
          <strong>{statsReady ? `${winRate(serverUser)}%` : '—'}</strong>
          <span>Win rate{statsReady ? ` over ${serverUser.matches} ${serverUser.matches === 1 ? 'duel' : 'duels'}` : ''}</span>
        </div>
        <div className="stat">
          <span className="stat-icon stat-foe"><Icon name="flame" size={20} /></span>
          <strong>{streak ?? '—'}</strong>
          <span>Day streak</span>
        </div>
      </section>

      <div className="grid-2">
        <section className="panel" aria-labelledby="cats-title">
          <div className="panel-head">
            <h2 id="cats-title">Jump into a category</h2>
            <a href="#/play" className="link">All categories</a>
          </div>
          <div className="cat-quick">
            {data.categories.map((c) => (
              <button
                key={c.id}
                type="button"
                className="cat-chip"
                style={{ '--cat': c.color }}
                disabled={!canPlay(data, c.id)}
                onClick={() => navigate(`/play?cat=${c.id}`)}
              >
                <span className="cat-chip-icon"><Icon name={c.icon} size={20} /></span>
                {c.name}
              </button>
            ))}
          </div>
        </section>

        <section className="panel" aria-labelledby="weekly-title">
          <div className="panel-head">
            <h2 id="weekly-title">This week's top five</h2>
            <a href="#/leaderboard" className="link">Full board</a>
          </div>
          {weeklyStatus === 'loading' && <p className="panel-note" role="status">Loading weekly rankings…</p>}
          {weeklyStatus === 'error' && <p className="panel-note" role="alert">{weeklyError}</p>}
          <ol className="mini-board">
            {(weeklyLeaderboard?.leaderboard || []).map((r) => (
              <li key={r.id} className={r.id === user.id ? 'is-me' : ''}>
                <span className="mini-rank">{r.rank}</span>
                <Avatar name={r.name} color={r.avatarColor} size={30} />
                <span className="mini-name">{r.name}{r.id === user.id && ' (you)'}</span>
                <span className="mini-xp">{formatNumber(r.xp)} XP</span>
              </li>
            ))}
          </ol>
          {weeklyStatus === 'ready' && weeklyLeaderboard?.leaderboard.length === 0 && <p className="panel-note">No weekly rankings yet.</p>}
        </section>
      </div>

      <section className="panel recommended-panel" aria-labelledby="recommendations-title">
        <div className="panel-head">
          <div>
            <h2 id="recommendations-title">Recommended for you</h2>
            <p className="panel-note">Suggestions based on your saved duel answers.</p>
          </div>
          {recommendationsStatus === 'error' && (
            <button type="button" className="btn btn-small" onClick={() => loadRecommendations(user.id)}>Try again</button>
          )}
        </div>
        {recommendationsStatus === 'loading' && <p className="panel-note" role="status">Finding a good category to try next…</p>}
        {recommendationsStatus === 'error' && (
          <p className="form-alert" role="alert">Recommendations could not be loaded: {recommendationsError}</p>
        )}
        {recommendationsStatus === 'ready' && recommendations.length === 0 && (
          <p className="panel-note">
            {categoriesStatus === 'ready' && data.categories.some((category) => canPlay(data, category.id))
              ? 'There are no recommendations to show right now.'
              : 'No categories are ready for a duel yet. Check back when more questions are published.'}
          </p>
        )}
        {recommendationsStatus === 'ready' && recommendations.length > 0 && (
          <ul className="recommendation-list">
            {recommendations.map((recommendation) => {
              const playable = canPlay(data, recommendation.categoryId)
              const label = recommendation.type === 'practise_next'
                ? 'Practise next'
                : recommendation.type === 'keep_it_up'
                  ? 'Keep it up'
                  : 'Explore'
              return (
                <li key={`${recommendation.type}-${recommendation.categoryId}`} className="recommendation-item">
                  <div className="recommendation-copy">
                    <span className="recommendation-kind">{label}</span>
                    <h3>{recommendation.categoryName}</h3>
                    <p>{recommendation.reason}</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-small recommendation-action"
                    disabled={!playable}
                    onClick={() => navigate(`/play?cat=${encodeURIComponent(recommendation.categoryId)}`)}
                    aria-label={`Start a duel in ${recommendation.categoryName}`}
                  >
                    Play this category
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <div className="grid-2">
        <section className="panel" aria-labelledby="recent-title">
          <div className="panel-head">
            <h2 id="recent-title">Recent duels</h2>
          </div>
          {matchHistoryStatus === 'loading' ? (
            <p className="panel-note" role="status">Loading saved duels…</p>
          ) : matchHistoryStatus === 'error' ? (
            <p className="panel-note" role="alert">Match history is unavailable until it can be loaded from the server.</p>
          ) : !matchHistory?.length ? (
            <EmptyState icon="swords" title="No duels yet" action={<button type="button" className="btn btn-primary btn-small" onClick={() => navigate('/play')}>Play your first duel</button>}>
              Your results will show up here once you finish a match.
            </EmptyState>
          ) : (
            <ul className="history">
              {matchHistory.slice(0, 5).map((h) => (
                <li key={h.matchId || h.id}>
                  <span className={`result-dot result-${h.result}`} aria-hidden="true" />
                  <div className="history-main">
                    <strong>{h.result === 'win' ? 'Won' : h.result === 'loss' ? 'Lost' : 'Drew'} against {h.oppName}</strong>
                    <small>{catName(h.categoryId)}, {timeAgo(h.at)}</small>
                  </div>
                  <div className="history-score">
                    <strong>{h.myScore} to {h.oppScore}</strong>
                    <small>+{formatNumber(h.xp)} XP</small>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel" aria-labelledby="badges-title">
          <div className="panel-head">
            <h2 id="badges-title">Badges</h2>
            <a href="#/profile" className="link">
              {serverUserStatus === 'ready' ? `${serverUser.badges.length} of ${BADGES.length} earned` : 'Unavailable'}
            </a>
          </div>
          {serverUserStatus === 'ready' ? (
            <>
              <ul className="badge-row">
                {BADGES.map((badge) => {
                  const earned = serverUser.badges.includes(badge.id)
                  return (
                    <li key={badge.id} className={`badge-mini ${earned ? 'is-earned' : ''}`} title={`${badge.name}: ${badge.description}`}>
                      <Icon name={earned ? badge.icon : 'lock'} size={22} />
                      <span className="sr-only">{badge.name}, {earned ? 'earned' : 'locked'}. {badge.description}</span>
                    </li>
                  )
                })}
              </ul>
              <p className="panel-note">Play consistently to unlock badges. Each one also pays out bonus XP.</p>
            </>
          ) : (
            <p className="panel-note" role={serverUserStatus === 'error' ? 'alert' : 'status'}>
              {serverUserStatus === 'error' ? 'Badges are unavailable until server data can be loaded.' : 'Loading your badges…'}
            </p>
          )}
        </section>
      </div>
    </div>
  )
}
