'use client'

import { useEffect, useState } from 'react'
import { Clock, Smile } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

interface EmojiPickerProps {
  onSelect: (emoji: string) => void
  disabled?: boolean
}

/**
 * A compact emoji picker for the chat composer.
 *
 * Desktop users on Windows/macOS don't get an on-screen emoji key like mobile
 * keyboards do, so this gives them a clickable picker. Recently used emojis are
 * kept in localStorage and shown first.
 */
const CATEGORIES: { id: string; label: string; icon: string; emojis: string[] }[] = [
  {
    id: 'smileys',
    label: 'Smileys & people',
    icon: '😀',
    emojis:
      '😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 ☹️ 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🤭 🤫 🤥 😶 😐 😑 😬 🙄 😯 😦 😧 😮 😲 🥱 😴 🤤 😪 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👿 👹 👺 🤡 💩 👻 💀 ☠️ 👽 👾 🤖 🎃 😺 😸 😹 😻 😼 😽 🙀 😿 😾'.split(
        ' '
      ),
  },
  {
    id: 'gestures',
    label: 'Gestures',
    icon: '👋',
    emojis:
      '👋 🤚 🖐️ ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🦾 🦵 🦶 👂 🦻 👃 🧠 🫀 🫁 🦷 🦴 👀 👁️ 👅 👄 💋'.split(
        ' '
      ),
  },
  {
    id: 'hearts',
    label: 'Hearts & feelings',
    icon: '❤️',
    emojis:
      '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 ♥️ 💯 💢 💥 💫 💦 💨 💬 💭 💤 ⭐ 🌟 ✨ ⚡ 🔥 🌈 ☀️ 🌙 🌝 🌚 🌞'.split(
        ' '
      ),
  },
  {
    id: 'animals',
    label: 'Animals & nature',
    icon: '🐶',
    emojis:
      '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐒 🐔 🐧 🐦 🐤 🐣 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🐛 🦋 🐌 🐞 🐜 🕷️ 🕸️ 🦂 🐢 🐍 🦎 🦖 🦕 🐙 🦑 🦐 🦞 🦀 🐡 🐠 🐟 🐬 🐳 🐋 🦈 🐊 🐅 🐆 🦓 🦍 🐘 🦛 🦏 🐪 🐫 🦒 🦘 🐄 🐎 🐖 🐏 🐑 🦙 🐐 🦌 🐕 🐩 🐈 🐓 🦃 🦚 🦜 🦢 🦩 🕊️ 🐇 🦝 🦨 🦡 🦦 🦥 🐁 🐀 🐿️ 🦔 🌵 🎄 🌲 🌳 🌴 🌱 🌿 ☘️ 🍀 🍁 🍂 🍃 🌾 🌺 🌻 🌼 🌷 🌹 🥀 💐 🌸 💮 🏵️ 🌼'.split(
        ' '
      ),
  },
  {
    id: 'food',
    label: 'Food & drink',
    icon: '🍔',
    emojis:
      '🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🍆 🥑 🥦 🥬 🥒 🌶️ 🫑 🌽 🥕 🧄 🧅 🥔 🍠 🥐 🥯 🍞 🥖 🥨 🧇 🥞 🧈 🍳 🧀 🥗 🥙 🌮 🌯 🥪 🥟 🥡 🍜 🍲 🍛 🍣 🍤 🍱 🍚 🍙 🍥 🍢 🍡 🍧 🍨 🍦 🥧 🧁 🍰 🎂 🍮 🍭 🍬 🍫 🍿 🍩 🍪 🌰 🥜 🍯 🥛 🍼 ☕ 🍵 🧃 🥤 🧋 🍶 🍺 🍻 🥂 🍷 🥃 🍸 🍹 🍾'.split(
        ' '
      ),
  },
  {
    id: 'activities',
    label: 'Activities',
    icon: '⚽',
    emojis:
      '⚽ 🏀 🏈 ⚾ 🥎 🎾 🏐 🏉 🥏 🎱 🏓 🏸 🏒 🏑 🥍 🏏 🥅 ⛳ 🏹 🎣 🤿 🥊 🥋 🎽 🛹 🛼 🛷 ⛸️ 🥌 🎿 ⛷️ 🏂 🪂 🏋️ 🤼 🤸 ⛹️ 🤺 🤾 🏌️ 🏇 🧘 🏄 🏊 🤽 🚣 🧗 🚵 🚴 🏆 🥇 🥈 🥉 🏅 🎖️ 🏵️ 🎫 🎟️ 🎪 🤹 🎭 🩰 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🎷 🎺 🎸 🎻 🎲 ♟️ 🎯 🎳 🎮 🎰 🧩'.split(
        ' '
      ),
  },
  {
    id: 'objects',
    label: 'Objects',
    icon: '💡',
    emojis:
      '⌚ 📱 📲 💻 ⌨️ 🖥️ 🖨️ 🖱️ 💽 💾 💿 📀 📼 📷 📸 📹 🎥 📽️ 📞 ☎️ 📟 📠 📺 📻 🎙️ 🧭 ⏱️ ⏲️ ⏰ 🕰️ ⌛ ⏳ 📡 🔋 🔌 💡 🔦 🕯️ 🧯 🛢️ 💸 💵 💰 💳 🧾 💎 ⚖️ 🪜 🧰 🪛 🔧 🔨 ⚒️ 🛠️ ⛏️ 🔩 ⚙️ 🧱 ⛓️ 🧲 🔫 💣 🧨 🪓 🔪 🗡️ ⚔️ 🛡️ 🚬 ⚰️ 🪦 ⚱️ 🏺 🔮 📿 🧿 💈 ⚗️ 🔭 🔬 🩹 🩺 💊 💉 🧬 🦠 🧫 🧪 🌡️ 🧹 🧺 🧻 🚽 🚿 🛁 🧼 🪥 🪒 🧽 🪣 🔑 🗝️ 🚪 🪑 🛋️ 🛏️ 🖼️ 🪞 🪟 🛍️ 🛒 🎁 🎈 🎏 🎀 🪄 🎊 🎉 🏮 🎐 🧧 ✉️ 📩 📨 📧 💌 📥 📤 📦 🏷️ 📪 📫 📬 📭 📮 🗳️ ✏️ ✒️ 🖋️ 🖊️ 🖌️ 🖍️ 📝 💼 📁 📂 🗂️ 📅 📆 🗒️ 🗓️ 📇 📈 📉 📊 📋 📌 📍 📎 🖇️ 📏 📐 ✂️ 🗃️ 🗄️ 🗑️ 🔒 🔓 🔏 🔐'.split(
        ' '
      ),
  },
  {
    id: 'symbols',
    label: 'Symbols',
    icon: '🔣',
    emojis:
      '✅ ☑️ ✔️ ❌ ✖️ ⭕ 🚫 ⚠️ ‼️ ⁉️ ❓ ❔ ❕ ❗ ➕ ➖ ➗ 🟰 ♾️ 💲 💱 💶 💷 💴 💵 💰 🔴 🟠 🟡 🟢 🔵 🟣 🟤 ⚫ ⚪ 🟥 🟧 🟨 🟩 🟦 🟪 🟫 ⬛ ⬜ ◼️ ◻️ ▪️ ▫️ 🔶 🔷 🔸 🔹 🔺 🔻 💠 🔘 🔳 🔲 🔈 🔉 🔊 🔇 📢 📣 📯 🔔 🔕 🎵 🎶 ♻️ ♿ 🚹 🚺 🚻 🚼 🚾 🛂 🛃 🛄 🛅 ⚕️ ☢️ ☣️ 🔞 📵 🚭'.split(
        ' '
      ),
  },
]

const RECENTS_KEY = 'mapstar_recent_emojis'
const MAX_RECENTS = 16

function loadRecents(): string[] {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(RECENTS_KEY) || '[]')
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === 'string').slice(0, MAX_RECENTS)
      : []
  } catch {
    return []
  }
}

export default function EmojiPicker({ onSelect, disabled = false }: EmojiPickerProps) {
  const [open, setOpen] = useState(false)
  const [categoryId, setCategoryId] = useState(CATEGORIES[0].id)
  const [recents, setRecents] = useState<string[]>([])

  useEffect(() => {
    setRecents(loadRecents())
  }, [])

  const activeCategory = CATEGORIES.find((category) => category.id === categoryId) || CATEGORIES[0]
  const activeEmojis = Array.from(new Set(activeCategory.emojis))

  function handleSelect(emoji: string) {
    onSelect(emoji)
    setOpen(false)

    setRecents((prev) => {
      const next = [emoji, ...prev.filter((value) => value !== emoji)].slice(0, MAX_RECENTS)
      try {
        window.localStorage.setItem(RECENTS_KEY, JSON.stringify(next))
      } catch {
        // Private mode / storage disabled: keep the in-memory list only.
      }
      return next
    })
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          className="h-9 w-9 p-0 text-[#78350F] hover:bg-[#FAF7F2] rounded-xl shrink-0 cursor-pointer"
          title="Add emoji"
          aria-label="Add emoji"
        >
          <Smile className="h-4 w-4" />
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        side="top"
        sideOffset={8}
        className="w-[320px] p-0 bg-white border-[#E5DAC8] rounded-2xl shadow-xl overflow-hidden z-[9999]"
      >
        <div className="flex items-center gap-0.5 px-2 pt-2 pb-1 border-b border-[#F0E6D8] overflow-x-auto">
          {CATEGORIES.map((category) => (
            <button
              key={category.id}
              type="button"
              onClick={() => setCategoryId(category.id)}
              title={category.label}
              aria-label={category.label}
              aria-pressed={category.id === activeCategory.id}
              className={`h-8 w-8 shrink-0 rounded-lg text-base leading-none flex items-center justify-center transition-colors cursor-pointer ${
                category.id === activeCategory.id
                  ? 'bg-[#78350F]'
                  : 'hover:bg-[#FAF7F2]'
              }`}
            >
              {category.icon}
            </button>
          ))}
        </div>

        <div className="max-h-[248px] overflow-y-auto p-2">
          {recents.length > 0 && (
            <>
              <div className="flex items-center gap-1.5 px-1 pb-1 text-[10px] font-semibold uppercase tracking-wide text-[#7C6859]">
                <Clock className="h-3 w-3" />
                Recently used
              </div>
              <div className="grid grid-cols-8 gap-0.5 mb-2">
                {recents.map((emoji) => (
                  <button
                    key={`recent-${emoji}`}
                    type="button"
                    onClick={() => handleSelect(emoji)}
                    title={emoji}
                    aria-label={emoji}
                    className="h-8 w-8 text-lg leading-none flex items-center justify-center rounded-lg hover:bg-[#FAF7F2] active:scale-95 transition"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <div className="mx-1 mb-1 border-t border-[#F0E6D8]" />
            </>
          )}

          <div className="grid grid-cols-8 gap-0.5">
            {activeEmojis.map((emoji) => (
              <button
                key={`${activeCategory.id}-${emoji}`}
                type="button"
                onClick={() => handleSelect(emoji)}
                title={emoji}
                aria-label={emoji}
                className="h-8 w-8 text-lg leading-none flex items-center justify-center rounded-lg hover:bg-[#FAF7F2] active:scale-95 transition"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>

        <div className="px-3 py-1.5 border-t border-[#F0E6D8] text-[10px] text-[#7C6859]">
          Windows tip: <kbd className="font-mono font-semibold">Win</kbd> +{' '}
          <kbd className="font-mono font-semibold">.</kbd> opens the system emoji keyboard too.
        </div>
      </PopoverContent>
    </Popover>
  )
}
