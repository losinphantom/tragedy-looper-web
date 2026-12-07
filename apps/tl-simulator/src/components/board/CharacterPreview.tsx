import { useState } from 'react';
import { getCharImageSrc, getCharLabel, LOCATION_LABELS_MAP, PLAYMAT_LOCATION_IDS } from './boardHelpers';
import { ImagePreview } from './ImagePreview';

interface CharacterPreviewProps {
  characterId: string;
  locationId: string;
  alive: boolean;
  onClose: () => void;
  manualActions?: {
    scope: string;
    move: (locationId: string) => void;
    toggleLife: () => void;
  };
}

export function CharacterPreview({ characterId, locationId, alive, onClose, manualActions }: CharacterPreviewProps) {
  const [moveScope, setMoveScope] = useState<string | null>(null);
  const choosingLocation = moveScope !== null && moveScope === manualActions?.scope;

  return (
    <ImagePreview kind="portrait" label={getCharLabel(characterId)} imageUrl={getCharImageSrc(characterId)} onClose={onClose}>
      {manualActions && (
        <div className="tl-portrait-actions" aria-label={choosingLocation ? '选择地点' : '角色操作'}>
          {choosingLocation ? (
            <>
              {PLAYMAT_LOCATION_IDS.filter(id => id !== locationId).map(id => (
                <button key={id} type="button" onClick={() => manualActions.move(id)}>{LOCATION_LABELS_MAP[id]}</button>
              ))}
              <button type="button" onClick={() => setMoveScope(null)}>取消移动</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setMoveScope(manualActions.scope)}>移动角色</button>
              <button type="button" onClick={manualActions.toggleLife}>{alive ? '标记死亡' : '复活角色'}</button>
            </>
          )}
        </div>
      )}
    </ImagePreview>
  );
}
