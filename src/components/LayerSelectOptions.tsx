import React from 'react';
import type { LayerSelectOption } from '../utils/layerTree';

interface LayerSelectOptionsProps {
  options: LayerSelectOption[];
}

/**
 * Rendert geordnete Ebenen-Einträge mit vollständigem Varianten-Pfad („Variante 1 / Betriebsmittel“)
 * und übersichtlichen `<optgroup>`-Blöcken pro Variante.
 */
export const LayerSelectOptions: React.FC<LayerSelectOptionsProps> = ({ options }) => {
  const chunks: { groupName: string | null; items: LayerSelectOption[] }[] = [];

  for (const opt of options) {
    const last = chunks[chunks.length - 1];
    if (last && last.groupName === opt.groupName) {
      last.items.push(opt);
    } else {
      chunks.push({ groupName: opt.groupName, items: [opt] });
    }
  }

  return (
    <>
      {chunks.map((chunk, idx) =>
        chunk.groupName ? (
          <optgroup key={`${chunk.groupName}-${idx}`} label={chunk.groupName}>
            {chunk.items.map((opt) => (
              <option key={opt.layer.id} value={opt.layer.id}>
                {opt.pathLabel}
                {opt.locked ? ' 🔒' : ''}
              </option>
            ))}
          </optgroup>
        ) : (
          chunk.items.map((opt) => (
            <option key={opt.layer.id} value={opt.layer.id}>
              {opt.pathLabel}
              {opt.locked ? ' 🔒' : ''}
            </option>
          ))
        ),
      )}
    </>
  );
};
