import { BotAvatar } from './BotAvatar'
import type { Bot } from '../lib/bots/roster'

/**
 * Boppy Fisher's "edit": while you play him he looks like the subject of a dark short-form chess edit (grain, vignette, scan lines, a slow
 * push-in, an occasional colour-split glitch, and his words as big subtitles). It is only styling around the original character's drawing;
 * the motion is slow and switches off for people who ask their device for reduced motion.
 */
export function EditStage({ bot, say, isCallout, rage, thinking }: { bot: Bot; say: string | null; isCallout: boolean; rage: number; thinking: boolean }) {
  return (
    <div className="edit-stage" data-edit-stage>
      <div className="edit-frame">
        <div className="edit-photo">
          <div className="edit-ghost edit-ghost-r" aria-hidden="true"><BotAvatar spec={bot.avatar} size={150} className="!rounded-none" /></div>
          <div className="edit-ghost edit-ghost-c" aria-hidden="true"><BotAvatar spec={bot.avatar} size={150} className="!rounded-none" /></div>
          <BotAvatar spec={bot.avatar} size={150} className="edit-main !rounded-none" title={bot.name} />
        </div>
        {/* a new key restarts the one-off furious shake and red flash each time he points out a mistake */}
        {rage > 0 && <div key={rage} className="edit-rage" aria-hidden="true" />}
        <div className="edit-grain" aria-hidden="true" />
        <div className="edit-scan" aria-hidden="true" />
        <div className="edit-vignette" aria-hidden="true" />
        <p className="edit-title"><span>BOPPY FISHER</span><span className="edit-title-sub">{thinking ? 'CALCULATING…' : `${bot.elo} · FINAL BOSS`}</span></p>
      </div>
      <p className={`edit-caption ${isCallout ? 'edit-caption-angry' : ''}`} aria-live="polite" data-callout={isCallout ? 'true' : 'false'}>
        {say ? <>“{say}”</> : <span className="opacity-0">.</span>}
      </p>
    </div>
  )
}
