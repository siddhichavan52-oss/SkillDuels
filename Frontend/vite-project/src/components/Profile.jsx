import { useEffect } from 'react'
import { BADGES, tierProgress } from './data'
import { loadLearningProfile, loadPlayerData, useStore } from './store'
import { Avatar, EmptyState, PageHeader, ProgressBar, TierChip } from './ui'
import { Icon } from './Icons'
import { effectiveStreak, formatNumber, timeAgo, winRate } from './utils'

function sampleText(sampleSize) {
  const answers = sampleSize?.answeredQuestions ?? 0
  const matches = sampleSize?.matches ?? 0
  return `Based on ${answers} ${answers === 1 ? 'answer' : 'answers'} across ${matches} ${matches === 1 ? 'duel' : 'duels'}.`
}

function LearningMetric({ label, value, sample, note }) {
  return (
    <div className="learning-metric">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{sample}</small>
      {note && <small>{note}</small>}
    </div>
  )
}

function LearningRadar({ categories }) {
  const centerX = 180
  const centerY = 135
  const radius = 82
  const angleAt = (index) => (-Math.PI / 2) + ((2 * Math.PI * index) / categories.length)
  const point = (index, scale) => ({
    x: centerX + Math.cos(angleAt(index)) * radius * scale,
    y: centerY + Math.sin(angleAt(index)) * radius * scale,
  })
  const ringPoints = (scale) => categories.map((_, index) => {
    const p = point(index, scale)
    return `${p.x},${p.y}`
  }).join(' ')
  const profilePoints = categories.map((category, index) => {
    const p = point(index, category.accuracy.value / 100)
    return `${p.x},${p.y}`
  }).join(' ')

  return (
    <svg className="learning-radar" viewBox="0 0 360 270" role="img" aria-label="Radar chart of saved answer accuracy by category">
      {[0.25, 0.5, 0.75, 1].map((scale) => (
        <polygon key={scale} points={ringPoints(scale)} className="learning-radar-grid" />
      ))}
      {categories.map((category, index) => {
        const axis = point(index, 1)
        const label = point(index, 1.28)
        const anchor = label.x < centerX - 8 ? 'end' : label.x > centerX + 8 ? 'start' : 'middle'
        const shortName = category.name.length > 13 ? `${category.name.slice(0, 12)}…` : category.name
        return (
          <g key={category.id}>
            <line x1={centerX} y1={centerY} x2={axis.x} y2={axis.y} className="learning-radar-axis" />
            <text x={label.x} y={label.y} textAnchor={anchor} dominantBaseline="middle" className="learning-radar-label">
              <title>{category.name}: {category.accuracy.value}% accuracy</title>
              {shortName}
            </text>
          </g>
        )
      })}
      <polygon points={profilePoints} className="learning-radar-profile" />
    </svg>
  )
}

export default function Profile({ user, navigate }) {
  const {
    data,
    learningProfile,
    learningProfileStatus,
    learningProfileError,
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
  useEffect(() => {
    loadLearningProfile(user.id)
    loadPlayerData(user.id)
  }, [user.id])
  const statsReady = serverUserStatus === 'ready' && !!serverUser
  const prog = statsReady ? tierProgress(serverUser.xp) : null
  const catName = (id) => data.categories.find((c) => c.id === id)?.name || 'Removed category'
  const retryProfile = () => loadPlayerData(user.id)
  const profileError = serverUserError || myRanksError || matchHistoryError

  return (
    <div className="stack">
      <PageHeader title="Your profile" />

      {profileError && (
        <section className="form-alert" role="alert">
          <span>Your Profile data could not be loaded from the server: {profileError}</span>
          <button type="button" className="btn btn-primary btn-small" onClick={retryProfile}>Retry</button>
        </section>
      )}

      <section className="profile-card" aria-labelledby="profile-name">
        <Avatar name={user.name} color={user.avatarColor} size={96} />
        <div className="profile-main">
          <h2 id="profile-name">{user.name}</h2>
          <p className="profile-email">{user.email}</p>
          <div className="profile-tier">
            {statsReady && <TierChip tier={prog.current} />}
            <span><strong>{statsReady ? formatNumber(serverUser.xp) : '—'}</strong> XP</span>
            <span>Global #{myRanksStatus === 'ready' ? myRanks?.globalRank ?? '—' : '—'}</span>
            <span>Weekly #{myRanksStatus === 'ready' ? myRanks?.weeklyRank ?? '—' : '—'}</span>
          </div>
          {statsReady && (
            <>
              <ProgressBar pct={prog.pct} label={prog.next ? `Progress to ${prog.next.name}` : 'Top tier reached'} />
              <p className="panel-note">{prog.next ? `${formatNumber(prog.remaining)} XP to ${prog.next.name}` : 'You are in the top tier.'}</p>
            </>
          )}
        </div>
      </section>

      <section className="stats stats-6" aria-label="Career stats">
        <div className="stat"><strong>{statsReady ? serverUser.matches : '—'}</strong><span>Duels played</span></div>
        <div className="stat"><strong>{statsReady ? serverUser.wins : '—'}</strong><span>Wins</span></div>
        <div className="stat"><strong>{statsReady ? serverUser.losses : '—'}</strong><span>Losses</span></div>
        <div className="stat"><strong>{statsReady ? serverUser.draws : '—'}</strong><span>Draws</span></div>
        <div className="stat"><strong>{statsReady ? `${winRate(serverUser)}%` : '—'}</strong><span>Win rate</span></div>
        <div className="stat"><strong>{statsReady ? effectiveStreak(serverUser) : '—'}</strong><span>Day streak</span></div>
      </section>

      <section className="panel learning-profile" aria-labelledby="learning-profile-title">
        <div className="panel-head">
          <div>
            <h2 id="learning-profile-title">Knowledge DNA</h2>
            <p className="learning-source">Based on saved completed duels from your account.</p>
          </div>
          {learningProfileStatus === 'error' && (
            <button type="button" className="btn btn-small" onClick={() => loadLearningProfile(user.id)}>Try again</button>
          )}
        </div>

        {learningProfileStatus === 'loading' && <p className="panel-note" role="status">Loading your saved duel profile…</p>}
        {learningProfileStatus === 'error' && <p className="form-alert" role="alert">Learning profile could not be loaded: {learningProfileError}</p>}
        {learningProfileStatus === 'ready' && learningProfile.metrics.matches.value === 0 && (
          <EmptyState icon="chart" title="Your learning profile is just starting" action={<button type="button" className="btn btn-primary btn-small" onClick={() => navigate('/play')}>Start a duel</button>}>
            Complete a duel with saved answers to build a profile from your backend match history.
          </EmptyState>
        )}
        {learningProfileStatus === 'ready' && learningProfile.metrics.matches.value > 0 && (() => {
          const { metrics, thresholds, categories, categoryComparison } = learningProfile
          const eligibleCategories = categories.filter((category) => category.eligibleForStrength)
          const accuracy = metrics.accuracy.value === null ? '—' : `${metrics.accuracy.value}%`
          const responseTime = metrics.averageResponseTimeSeconds.value === null ? '—' : `${metrics.averageResponseTimeSeconds.value}s`
          const consistency = metrics.consistencyVariationPercentagePoints.value === null
            ? 'Not enough data'
            : `${metrics.consistencyVariationPercentagePoints.value} pp`
          const improvement = metrics.improvementPercentagePoints.value === null
            ? 'Not enough data'
            : `${metrics.improvementPercentagePoints.value > 0 ? '+' : ''}${metrics.improvementPercentagePoints.value} pp`
          const categoryReason = categoryComparison.eligibleCategories < 2
            ? `At least 2 categories need ${thresholds.categoryMinimumAnsweredQuestions} answered questions across ${thresholds.categoryMinimumMatches} duels each; ${categoryComparison.eligibleCategories} qualify so far.`
            : categoryComparison.strongestTied && categoryComparison.weakestTied
              ? 'All qualifying categories have the same accuracy, so neither is labeled strongest or weakest.'
              : categoryComparison.strongestTied
                ? 'The top category accuracy is tied, so no unique strongest category is labeled.'
                : categoryComparison.weakestTied
                  ? 'The lowest category accuracy is tied, so no unique weakest category is labeled.'
                  : 'There is not enough distinct category data to choose a strongest or weakest category.'
          return (
            <>
              <div className="learning-metrics">
                <LearningMetric label="Accuracy" value={accuracy} sample={sampleText(metrics.accuracy.sampleSize)} />
                <LearningMetric label="Average response time" value={responseTime} sample={sampleText(metrics.averageResponseTimeSeconds.sampleSize)} />
                <LearningMetric
                  label="Match accuracy variation"
                  value={consistency}
                  sample={sampleText(metrics.consistencyVariationPercentagePoints.sampleSize)}
                  note={metrics.consistencyVariationPercentagePoints.value === null
                    ? `${metrics.consistencyVariationPercentagePoints.eligibleMatches ?? metrics.consistencyVariationPercentagePoints.sampleSize.matches} of ${thresholds.consistencyMinimumMatches} eligible matches; each needs ${thresholds.matchMinimumAnsweredQuestions} answered questions.`
                    : 'Lower variation means steadier accuracy.'}
                />
                <LearningMetric
                  label="Accuracy change over time"
                  value={improvement}
                  sample={sampleText(metrics.improvementPercentagePoints.sampleSize)}
                  note={metrics.improvementPercentagePoints.value === null
                    ? `${metrics.improvementPercentagePoints.eligibleMatches} of ${thresholds.improvementMinimumMatches} eligible matches; compares the first and latest ${thresholds.improvementWindowMatches}.`
                    : `Difference between the first and latest ${thresholds.improvementWindowMatches} eligible matches.`}
                />
                <LearningMetric label="Answered questions" value={metrics.answeredQuestions.value} sample={sampleText(metrics.answeredQuestions.sampleSize)} />
                <LearningMetric label="Saved matches" value={metrics.matches.value} sample={sampleText(metrics.matches.sampleSize)} />
              </div>

              <div className="learning-categories">
                <section aria-labelledby="category-comparison-title">
                  <h3 id="category-comparison-title">Category strengths</h3>
                  {learningProfile.strongestCategory || learningProfile.weakestCategory ? (
                    <div className="learning-strengths">
                      {learningProfile.strongestCategory && (
                        <p><strong>Strongest:</strong> {learningProfile.strongestCategory.name} ({learningProfile.strongestCategory.accuracy.value}%, {sampleText(learningProfile.strongestCategory.accuracy.sampleSize)})</p>
                      )}
                      {learningProfile.weakestCategory && (
                        <p><strong>Needs practice:</strong> {learningProfile.weakestCategory.name} ({learningProfile.weakestCategory.accuracy.value}%, {sampleText(learningProfile.weakestCategory.accuracy.sampleSize)})</p>
                      )}
                    </div>
                  ) : (
                    <p className="panel-note">{categoryReason}</p>
                  )}
                  {(learningProfile.strongestCategory || learningProfile.weakestCategory) && (categoryComparison.strongestTied || categoryComparison.weakestTied) && (
                    <p className="panel-note">{categoryReason}</p>
                  )}
                  <p className="panel-note">Category breakdowns are available; question topics are not stored.</p>
                  <p className="panel-note">Confidence calibration is omitted because saved answers contain no confidence rating.</p>
                </section>
                <section aria-labelledby="category-radar-title">
                  <h3 id="category-radar-title">Accuracy by category</h3>
                  {eligibleCategories.length >= 3
                    ? <LearningRadar categories={eligibleCategories} />
                    : <p className="panel-note">The radar chart needs at least 3 qualifying categories. {eligibleCategories.length} currently qualify.</p>}
                </section>
              </div>

              {categories.length > 0 && (
                <ul className="learning-category-list" aria-label="Saved answer accuracy by category">
                  {categories.map((category) => (
                    <li key={category.id}>
                      <span>{category.name}</span>
                      <strong>{category.accuracy.value === null ? '—' : `${category.accuracy.value}%`}</strong>
                      <small>{sampleText(category.sampleSize)} {!category.eligibleForStrength && `Strengths need ${thresholds.categoryMinimumAnsweredQuestions} answered questions across ${thresholds.categoryMinimumMatches} duels.`}</small>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )
        })()}
      </section>

      <section className="panel" aria-labelledby="badges-h">
        <div className="panel-head">
          <h2 id="badges-h">Badges</h2>
          <span className="panel-note">{statsReady ? `${serverUser.badges.length} of ${BADGES.length} earned` : 'Unavailable'}</span>
        </div>
        {statsReady ? (
          <ul className="badge-grid">
            {BADGES.map((badge) => {
              const earned = serverUser.badges.includes(badge.id)
              return (
                <li key={badge.id} className={`badge-card ${earned ? 'is-earned' : ''}`}>
                  <span className={`badge-big ${earned ? 'is-earned' : ''}`}><Icon name={earned ? badge.icon : 'lock'} size={26} /></span>
                  <div>
                    <strong>{badge.name}</strong>
                    <small>{badge.description}</small>
                    <small className="badge-bonus">{earned ? 'Earned' : `Worth +${badge.bonus} XP`}</small>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="panel-note" role={serverUserStatus === 'error' ? 'alert' : 'status'}>
            {serverUserStatus === 'error' ? 'Badges are unavailable until server data can be loaded.' : 'Loading your badges…'}
          </p>
        )}
      </section>

      <section className="panel" aria-labelledby="hist-h">
        <div className="panel-head"><h2 id="hist-h">Match history</h2></div>
        {matchHistoryStatus === 'loading' && <p className="panel-note" role="status">Loading saved duels…</p>}
        {matchHistoryStatus === 'error' && <p className="panel-note" role="alert">Match history is unavailable until it can be loaded from the server.</p>}
        {matchHistoryStatus === 'ready' && matchHistory.length === 0 ? (
          <EmptyState icon="swords" title="Nothing here yet" action={<button type="button" className="btn btn-primary btn-small" onClick={() => navigate('/play')}>Start a duel</button>}>
            Finish a match and it will be listed here with the XP you earned.
          </EmptyState>
        ) : matchHistoryStatus === 'ready' && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Result</th>
                  <th scope="col">Opponent</th>
                  <th scope="col" className="col-hide">Category</th>
                  <th scope="col" className="num">Score</th>
                  <th scope="col" className="num">XP</th>
                  <th scope="col" className="col-hide num">When</th>
                </tr>
              </thead>
              <tbody>
                {matchHistory.map((h) => (
                  <tr key={h.id}>
                    <td><span className={`chip chip-${h.result === 'win' ? 'win' : h.result === 'loss' ? 'lose' : 'draw'}`}>{h.result === 'win' ? 'Win' : h.result === 'loss' ? (h.forfeited ? 'Forfeit' : 'Loss') : 'Draw'}</span></td>
                    <td>{h.oppName}</td>
                    <td className="col-hide">{catName(h.categoryId)}</td>
                    <td className="num">{h.myScore} to {h.oppScore}</td>
                    <td className="num"><strong>+{formatNumber(h.xp)}</strong></td>
                    <td className="col-hide num">{timeAgo(h.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
