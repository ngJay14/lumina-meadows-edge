import { BookOpen } from 'lucide-react';
import {
  ITEM_ELEMENT_META,
  ITEM_ELEMENTS,
  type ItemElement,
  type LocalizedLabel,
} from '../../../shared/itemAssetTypes.mjs';
import { FieldHelpLabel } from './FieldHelpLabel';

export interface LoreMetaValue {
  description: LocalizedLabel;
  element?: ItemElement;
  flavorQuote?: LocalizedLabel;
  lore?: LocalizedLabel;
  origin?: LocalizedLabel;
  usageTip?: LocalizedLabel;
}

interface AdminLoreMetaSectionProps {
  value: LoreMetaValue;
  onChange: (patch: Partial<LoreMetaValue>) => void;
}

export function AdminLoreMetaSection({ value, onChange }: AdminLoreMetaSectionProps) {
  const quote = value.flavorQuote ?? { vi: '', en: '' };
  const lore = value.lore ?? { vi: '', en: '' };
  const origin = value.origin ?? { vi: '', en: '' };
  const usageTip = value.usageTip ?? { vi: '', en: '' };
  const element: ItemElement = value.element ?? 'NONE';

  return (
    <div className="p-3 rounded-xl bg-stone-950/70 border border-amber-500/25 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
          <BookOpen className="w-3.5 h-3.5" />
          <span>Mô tả chi tiết, Nguồn gốc & Cốt truyện (Player có thể bấm đọc)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <FieldHelpLabel label="Nguyên tố:" helpKey="loreElement" />
          <select
            value={element}
            onChange={(e) => onChange({ element: e.target.value as ItemElement })}
            className="px-2 py-1 rounded-lg bg-stone-900 border border-stone-700 text-[11px] font-bold text-stone-100"
          >
            {ITEM_ELEMENTS.map((el) => (
              <option key={el} value={el}>
                {ITEM_ELEMENT_META[el].label.vi} ({ITEM_ELEMENT_META[el].label.en})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Description VI / EN */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <div>
          <FieldHelpLabel label="Mô tả công dụng (VI)" helpKey="loreDescription" />
          <input
            type="text"
            value={value.description?.vi ?? ''}
            onChange={(e) =>
              onChange({ description: { ...(value.description ?? { vi: '', en: '' }), vi: e.target.value } })
            }
            placeholder="Mô tả ngắn gọn công dụng..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100"
          />
        </div>
        <div>
          <FieldHelpLabel label="Description (EN)" helpKey="loreDescription" />
          <input
            type="text"
            value={value.description?.en ?? ''}
            onChange={(e) =>
              onChange({ description: { ...(value.description ?? { vi: '', en: '' }), en: e.target.value } })
            }
            placeholder="Short functional description..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100"
          />
        </div>
      </div>

      {/* Flavor Quote VI / EN */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <div>
          <FieldHelpLabel label="Lời trích dẫn / Khắc chữ (VI)" helpKey="loreFlavorQuote" />
          <input
            type="text"
            value={quote.vi}
            onChange={(e) => onChange({ flavorQuote: { ...quote, vi: e.target.value } })}
            placeholder="“Câu trích dẫn in nghiêng...”"
            className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-amber-100 italic"
          />
        </div>
        <div>
          <FieldHelpLabel label="Flavor Quote (EN)" helpKey="loreFlavorQuote" />
          <input
            type="text"
            value={quote.en}
            onChange={(e) => onChange({ flavorQuote: { ...quote, en: e.target.value } })}
            placeholder="“Italic flavor quote...”"
            className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-amber-100 italic"
          />
        </div>
      </div>

      {/* Origin & Usage Tip VI / EN */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <div>
          <FieldHelpLabel label="Nguồn gốc / Nơi thu thập (VI)" helpKey="loreOrigin" />
          <input
            type="text"
            value={origin.vi}
            onChange={(e) => onChange({ origin: { ...origin, vi: e.target.value } })}
            placeholder="Rơi từ Boss / Mua tại Cửa Hàng..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100"
          />
        </div>
        <div>
          <FieldHelpLabel label="Origin / Source (EN)" helpKey="loreOrigin" />
          <input
            type="text"
            value={origin.en}
            onChange={(e) => onChange({ origin: { ...origin, en: e.target.value } })}
            placeholder="Dropped by Bosses / Purchased at Shops..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100"
          />
        </div>
        <div>
          <FieldHelpLabel label="Mẹo sử dụng / Chiến thuật (VI)" helpKey="loreUsageTip" />
          <input
            type="text"
            value={usageTip.vi}
            onChange={(e) => onChange({ usageTip: { ...usageTip, vi: e.target.value } })}
            placeholder="Gợi ý cách dùng hiệu quả..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100"
          />
        </div>
        <div>
          <FieldHelpLabel label="Tactical Tip (EN)" helpKey="loreUsageTip" />
          <input
            type="text"
            value={usageTip.en}
            onChange={(e) => onChange({ usageTip: { ...usageTip, en: e.target.value } })}
            placeholder="Combat or economy tip..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100"
          />
        </div>
      </div>

      {/* Lore Textareas VI / EN */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <div>
          <FieldHelpLabel label="Cốt truyện / Biên niên sử (VI)" helpKey="loreChronicle" />
          <textarea
            rows={3}
            value={lore.vi}
            onChange={(e) => onChange({ lore: { ...lore, vi: e.target.value } })}
            placeholder="Viết cốt truyện chi tiết cho vật phẩm..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100 leading-relaxed resize-y"
          />
        </div>
        <div>
          <FieldHelpLabel label="Chronicle & Lore (EN)" helpKey="loreChronicle" />
          <textarea
            rows={3}
            value={lore.en}
            onChange={(e) => onChange({ lore: { ...lore, en: e.target.value } })}
            placeholder="Write detailed lore chronicle..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100 leading-relaxed resize-y"
          />
        </div>
      </div>
    </div>
  );
}
