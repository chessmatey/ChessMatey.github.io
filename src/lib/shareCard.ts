import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Chess } from 'chess.js'
import { PieceSvg } from '../components/PieceSvg'
import { BotAvatar } from '../components/BotAvatar'
import type { AvatarSpec } from './bots/roster'
import { BOARD_THEMES, type BoardThemeId, type PieceStyle } from './settings'

/**
 * The picture you can share after a game against a bot. It is drawn as one SVG (the real final position, the
 * bot's face, a headline that says what actually happened) and turned into a PNG in the browser.
 * It never claims more than the game did: a loss says the bot won, and bot Elo is labelled as this site's own scale.
 */
export interface ShareCardInput {
  fen: string
  orientation: 'w' | 'b'
  result: 'win' | 'loss' | 'draw'
  botName: string
  botElo: number
  botAvatar: AvatarSpec
  plies: number
  detail: string
  crowns: number
  boardTheme: BoardThemeId
  pieceStyle: PieceStyle
}

export const CARD_SIZE = 1080
const BOARD_X = 180
const BOARD_Y = 300
const SQ = 90

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function headlineFor(result: ShareCardInput['result'], botName: string): string {
  return result === 'win' ? `I beat ${botName}` : result === 'loss' ? `${botName} beat me` : `I drew with ${botName}`
}

/** Puts a nested <svg> at a position and size; the React markup has none of its own. */
function place(markup: string, x: number, y: number, size: number): string {
  return markup.replace(/<svg /, `<svg x="${x}" y="${y}" width="${size}" height="${size}" `)
}

export function buildShareSvg(i: ShareCardInput): string {
  const theme = BOARD_THEMES[i.boardTheme] ?? BOARD_THEMES.emerald
  const board = new Chess(i.fen).board()
  const flip = i.orientation === 'b'
  const squares: string[] = []
  const pieces: string[] = []
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const rank = flip ? 7 - r : r
      const file = flip ? 7 - f : f
      const x = BOARD_X + f * SQ
      const y = BOARD_Y + r * SQ
      const light = (rank + file) % 2 === 0
      squares.push(`<rect x="${x}" y="${y}" width="${SQ}" height="${SQ}" fill="${light ? theme.light : theme.dark}"/>`)
      const cell = board[rank][file]
      if (cell) {
        const style = i.pieceStyle === 'outline' ? 'classic' : i.pieceStyle
        const markup = renderToStaticMarkup(createElement(PieceSvg, { type: cell.type, color: cell.color, palette: style, shadow: false }))
        pieces.push(place(markup, x + 4, y + 4, SQ - 8))
      }
    }
  }
  const avatar = place(renderToStaticMarkup(createElement(BotAvatar, { spec: i.botAvatar, size: 110 })).replace(/ width="110" height="110"/, ''), 890, 60, 110)
  const headline = headlineFor(i.result, i.botName)
  const sub = `${i.botName} · ${i.botElo} on this site's bot scale · ${Math.ceil(i.plies / 2)} moves`
  const accent = i.result === 'win' ? '#f2cf6a' : i.result === 'draw' ? '#9fb4d9' : '#e9edf7'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_SIZE}" height="${CARD_SIZE}" viewBox="0 0 ${CARD_SIZE} ${CARD_SIZE}" font-family="Helvetica, Arial, sans-serif">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d1220"/><stop offset="1" stop-color="#1c2540"/></linearGradient>
<clipPath id="av"><rect x="890" y="60" width="110" height="110" rx="22"/></clipPath>
</defs>
<rect width="${CARD_SIZE}" height="${CARD_SIZE}" fill="url(#bg)"/>
<text x="80" y="104" font-size="34" font-weight="700" fill="#8fd16a">chessmatey</text>
<text x="80" y="206" font-size="76" font-weight="800" fill="${accent}">${esc(headline)}</text>
<text x="80" y="256" font-size="29" fill="#aab3cc">${esc(sub)}</text>
<g clip-path="url(#av)">${avatar}</g>
<rect x="${BOARD_X - 8}" y="${BOARD_Y - 8}" width="${SQ * 8 + 16}" height="${SQ * 8 + 16}" rx="10" fill="#050810"/>
${squares.join('\n')}
${pieces.join('\n')}
<text x="${CARD_SIZE / 2}" y="1038" font-size="28" text-anchor="middle" fill="#c9d1e6">${esc(i.detail)}${i.crowns > 0 ? ` · ${i.crowns} crown${i.crowns === 1 ? '' : 's'}` : ''}</text>
<text x="${CARD_SIZE / 2}" y="1066" font-size="22" text-anchor="middle" fill="#7d88a6">Play free at chessmatey.github.io</text>
</svg>`
}

/** Draws the SVG on a canvas and returns a PNG. Browser only. */
export async function svgToPngBlob(svg: string, size = CARD_SIZE): Promise<Blob> {
  const img = new Image()
  const loaded = new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('Could not draw the result image'))
  })
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await loaded
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available in this browser')
  ctx.drawImage(img, 0, 0, size, size)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the image'))), 'image/png'))
}

/** Shares the image with the device's share sheet when it can take files, otherwise downloads it. Returns what happened. */
export async function shareOrDownload(blob: Blob, fileName: string, text: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], fileName, { type: 'image/png' })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text, title: 'chessmatey' })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
      // any other failure: fall back to the download below
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}
