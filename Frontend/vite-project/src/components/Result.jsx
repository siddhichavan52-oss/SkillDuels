import { Avatar, ProgressBar, TierChip } from './ui'
import { Icon } from './Icons'
import { tierProgress } from './data'
import { formatNumber } from './utils'

const LETTERS = ['A', 'B', 'C', 'D']

export default function Result({ outcome, user, navigate, sync, onRetry }) {
  const { summary, res } = outcome
  const pending = !summary || summary.pending
  const result = pending ? null : summary.result
  const after = summary?.after
  const progAfter = after ? tierProgress(after.xp) : null
  const headline = pending
    ? sync?.status === 'error' ? 'Result not confirmed' : 'Duel submitted'
    : res.forfeited
      ? 'You left the match'
      : res.oppForfeit
        ? `${res.opponent.name} left, so you win`
        : result === 'win'
          ? 'You won the duel'
          : result === 'loss'
            ? `${res.opponent.name} took this one`
            : "It's a draw"
  const share = (res.myScore + 30) / (res.myScore + res.oppScore + 60)
  const breakdown = summary?.breakdown || {}
  const newBadges = summary?.newBadges || []

  return (
    <div className="stack result">
      <section className={`result-banner ${result ? `result-banner-${result}` : ''}`} aria-labelledby="result-title">
        <h1 id="result-title">{headline}</h1>
        <div className="result-scores">
          <div className="result-side">
            <Avatar name={user.name} color={user.avatarColor} size={56} />
            <strong>{user.name}</strong>
            <span className="result-pts result-pts-you">{res.myScore}</span>
          </div>
          <span className="versus-vs">VS</span>
          <div className="result-side">
            <Avatar name={res.opponent.name} color={res.opponent.avatarColor} size={56} />
            <strong>{res.opponent.name}</strong>
            <span className="result-pts result-pts-foe">{res.oppScore}</span>
          </div>
        </div>
        <div className="tug" role="img" aria-label={`Final score: you ${res.myScore}, ${res.opponent.name} ${res.oppScore}`}>
          <span className="tug-you" style={{ flexGrow: share * 100 }} />
          <span className="tug-foe" style={{ flexGrow: (1 - share) * 100 }} />
        </div>
        <p className="result-meta">
          {res.categoryName}. {res.correct} of {res.total} correct
          {res.avgTime != null && `, ${res.avgTime.toFixed(1)} seconds per answer`}.
        </p>
      </section>

      {pending ? (
        <section className="panel" aria-labelledby="pending-title">
          <div className="panel-head"><h2 id="pending-title">Waiting for the server result</h2></div>
          <p className="panel-note">
            {sync?.status === 'error'
              ? 'The server has not confirmed this duel yet. Your XP, rank and final result are not available until it does.'
              : 'Your duel was submitted. XP, rank and the final result will appear after the server finishes processing it.'}
          </p>
          {sync?.status === 'saved' && summary?.pending && (
            <button type="button" className="btn btn-primary btn-small" onClick={onRetry}>Check result again</button>
          )}
        </section>
      ) : (
        <div className="grid-2">
          <section className="panel" aria-labelledby="xp-title">
            <div className="panel-head"><h2 id="xp-title">XP earned</h2></div>
            <dl className="breakdown">
              <div><dt>Match points</dt><dd>+{formatNumber(breakdown.match || 0)}</dd></div>
              <div><dt>{result === 'win' ? 'Win bonus' : result === 'draw' ? 'Draw bonus' : 'Participation bonus'}</dt><dd>+{formatNumber(breakdown.result || 0)}</dd></div>
              {(breakdown.streak || 0) > 0 && <div><dt>Daily streak bonus ({summary.streak} days)</dt><dd>+{formatNumber(breakdown.streak)}</dd></div>}
              {(breakdown.badges || 0) > 0 && <div><dt>Badge bonus</dt><dd>+{formatNumber(breakdown.badges)}</dd></div>}
              <div className="breakdown-total"><dt>Total</dt><dd>+{formatNumber(summary.xpGained)} XP</dd></div>
            </dl>
          </section>

          <section className="panel" aria-labelledby="rank-title">
            <div className="panel-head"><h2 id="rank-title">Your standing</h2></div>
            <div className="standing">
              <div className="standing-row">
                <TierChip tier={after.tier} />
                <span><strong>{formatNumber(after.xp)}</strong> XP</span>
              </div>
              <ProgressBar pct={progAfter.pct} label={progAfter.next ? `Progress to ${progAfter.next.name}` : 'Top tier reached'} tone="you" />
              <p className="panel-note">
                {progAfter.next
                  ? `${formatNumber(progAfter.remaining)} XP to ${progAfter.next.name}.`
                  : 'You are in the top tier.'}
              </p>
            </div>
          </section>
        </div>
      )}

      {newBadges.length > 0 && (
        <section className="panel unlocked" aria-labelledby="badge-title">
          <div className="panel-head"><h2 id="badge-title">Badges unlocked</h2></div>
          <ul className="unlocked-list">
            {newBadges.map((badge) => (
              <li key={badge.id}>
                <span className="badge-big is-earned"><Icon name={badge.icon} size={26} /></span>
                <div>
                  <strong>{badge.name}</strong>
                  <small>{badge.description} +{badge.bonus} XP</small>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {res.rows.length > 0 && (
        <section className="panel" aria-labelledby="review-title">
          <div className="panel-head"><h2 id="review-title">Question review</h2></div>
          <ol className="review">
            {res.rows.map((row, index) => (
              <li key={row.id + index}>
                <p className="review-q">{row.text}</p>
                <p className="review-a">Correct answer: <strong>{LETTERS[row.answer]}. {row.options[row.answer]}</strong></p>
                <div className="review-chips">
                  <span className={`chip ${row.mine?.correct ? 'chip-win' : 'chip-lose'}`}>
                    You: {row.mine ? (row.mine.choice === null ? 'no answer' : row.mine.correct ? `correct, +${row.mine.points}` : 'wrong') : 'not played'}
                  </span>
                  <span className={`chip ${row.theirs?.correct ? 'chip-win' : 'chip-lose'}`}>
                    {res.opponent.name}: {row.theirs ? (row.theirs.choice === null ? 'no answer' : row.theirs.correct ? `correct, +${row.theirs.points}` : 'wrong') : 'no answer'}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {sync?.status === 'saving' && <p className="panel-note" role="status">Saving your duel result to the server…</p>}
      {sync?.status === 'error' && (
        <section className="form-alert result-save-alert" role="alert">
          <span>{sync.message} {sync.pendingSaved ? 'The pending result is still saved in this tab.' : 'The result remains on this screen; Retry will attempt to save it again.'}</span>
          <button type="button" className="btn btn-primary" onClick={onRetry}>Retry</button>
        </section>
      )}
      {sync?.status === 'saved' && !pending && <p className="panel-note" role="status">Your duel result was saved to the server.</p>}

      <div className="result-actions">
        <button type="button" className="btn btn-primary btn-lg" onClick={() => navigate(`/play?cat=${res.categoryId}`)}>
          <Icon name="refresh" size={20} /> Play again
        </button>
        <button type="button" className="btn btn-lg" onClick={() => navigate('/leaderboard')}>
          <Icon name="trophy" size={20} /> Leaderboard
        </button>
        <button type="button" className="btn btn-ghost btn-lg" onClick={() => navigate('/')}>Back to home</button>
      </div>
    </div>
  )
}
