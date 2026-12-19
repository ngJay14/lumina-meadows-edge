import { GraduationCap, Lock, Save, Shield, Swords, Unlock, User, Users } from 'lucide-react';
import type { GameModesConfig } from '../../data/gameConfig';

interface AdminGameModesTabProps {
  gameModes: GameModesConfig;
  saving: boolean;
  onChange: (next: GameModesConfig) => void;
  onSave: (next: GameModesConfig) => Promise<void>;
}

const MODE_CARDS: Array<{
  key: 'soloEnabled' | 'coopEnabled' | 'pvpEnabled' | 'tutorialEnabled';
  title: string;
  subtitle: string;
  icon: typeof User;
  accent: string;
}> = [
  {
    key: 'soloEnabled',
    title: 'Chơi Đơn (Solo Open World)',
    subtitle: 'Khám phá thế giới mở 1 người chơi & 5 Thánh Địa Boss',
    icon: User,
    accent: 'text-amber-300',
  },
  {
    key: 'coopEnabled',
    title: 'Hợp Tác (Co-op 1–5 Người)',
    subtitle: 'Tạo/vào phòng Co-op, đánh Boss & chia sẻ chiến lợi phẩm',
    icon: Users,
    accent: 'text-emerald-300',
  },
  {
    key: 'pvpEnabled',
    title: 'Đối Kháng (PvP Battle Royale)',
    subtitle: 'Đấu trường sinh tồn 2–5 người & vòng bo sương độc',
    icon: Swords,
    accent: 'text-rose-300',
  },
  {
    key: 'tutorialEnabled',
    title: 'Hướng Dẫn Tân Thủ (Tutorial)',
    subtitle: 'Màn chơi hướng dẫn tương tác cho người mới',
    icon: GraduationCap,
    accent: 'text-sky-300',
  },
];

export function AdminGameModesTab({ gameModes, saving, onChange, onSave }: AdminGameModesTabProps) {
  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-2xl bg-[#16100c] border border-[#7c5a3a]/75 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/50 flex items-center justify-center">
            <Shield className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <h2 className="font-display font-bold text-base text-amber-100">
              Bật / Tắt Chế Độ Chơi (Feature Flags)
            </h2>
            <p className="text-[11px] text-stone-400">
              Khoá/mở tức thì trên giao diện người chơi & chặn cứng trên WebSocket Server
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void onSave(gameModes)}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-orange-600 hover:brightness-110 border border-amber-300/70 text-amber-50 text-xs font-extrabold shadow transition disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Đang lưu...' : 'Lưu & Áp Dụng Ngay'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {MODE_CARDS.map((card) => {
          const Icon = card.icon;
          const enabled = gameModes[card.key];
          return (
            <div
              key={card.key}
              className={`p-4 rounded-2xl border transition flex items-center justify-between gap-3 ${
                enabled
                  ? 'bg-[#16100c] border-[#7c5a3a]/70'
                  : 'bg-rose-950/20 border-rose-500/45'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#0f0b08] border border-stone-700 flex items-center justify-center shrink-0">
                  <Icon className={`w-5 h-5 ${enabled ? card.accent : 'text-stone-500'}`} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-amber-100 truncate">{card.title}</div>
                  <div className="text-[11px] text-stone-400 truncate">{card.subtitle}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onChange({ ...gameModes, [card.key]: !enabled })}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-extrabold transition ${
                  enabled
                    ? 'bg-emerald-950/75 hover:bg-emerald-900/75 border-emerald-400/70 text-emerald-200'
                    : 'bg-rose-950/80 hover:bg-rose-900/80 border-rose-400/70 text-rose-200'
                }`}
              >
                {enabled ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                {enabled ? 'Đang mở' : 'Đã khoá'}
              </button>
            </div>
          );
        })}
      </div>

      <div className="p-4 rounded-2xl bg-[#16100c] border border-[#5b4129]/65 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-bold text-amber-200 mb-1">
            Thông báo khi chế độ bị khoá (Tiếng Việt)
          </label>
          <input
            type="text"
            value={gameModes.lockReasonVi}
            onChange={(e) => onChange({ ...gameModes, lockReasonVi: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-[#0d0907] border border-[#5b4129] text-xs text-amber-100"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-amber-200 mb-1">
            Lock Notice Message (English)
          </label>
          <input
            type="text"
            value={gameModes.lockReasonEn}
            onChange={(e) => onChange({ ...gameModes, lockReasonEn: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-[#0d0907] border border-[#5b4129] text-xs text-amber-100"
          />
        </div>
      </div>
    </div>
  );
}
