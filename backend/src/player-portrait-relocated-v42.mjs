/**
 * #1159 — read compatibility for approved V4.2 portraits renumbered once.
 * The frozen V4.2 core stays untouched: a relocated snapshot is verified against
 * the exact player ID its face was derived from. No generation and no writes.
 */
import {renderFamilyV42PortraitPromptFromSnapshot as renderOriginalV42} from './player-portrait-family-v42.mjs';

/** Closed list: new permanent ID -> original ID. A snapshot may name only its own
 * registered anchor, never another identity. */
export const RELOCATED_V42_PORTRAIT_ANCHORS=Object.freeze({
 1:5906,2:5926,3:5967,4:5987,5:6010,6:6037,7:6054,8:6071,9:6101,10:6119,11:6155,12:6186,13:6209,14:6227,15:6247,16:6283,17:6317,18:6329,19:6344,20:6390,21:6408,22:6439
});

/** Same contract as the V4.2 renderer; snapshots without an anchor are passed through. */
export async function renderFamilyV42PortraitPromptFromSnapshot(snapshot){
 if(!snapshot||typeof snapshot!=='object'||!Object.hasOwn(snapshot,'identity_anchor_player_id'))
  return renderOriginalV42(snapshot);
 const {identity_anchor_player_id:anchor,...original}=snapshot;
 if(!Number.isSafeInteger(original.player_id)||
    !Object.hasOwn(RELOCATED_V42_PORTRAIT_ANCHORS,original.player_id)||
    anchor!==RELOCATED_V42_PORTRAIT_ANCHORS[original.player_id])
  throw new TypeError('invalid_v42_portrait_anchor');
 return renderOriginalV42({...original,player_id:anchor});
}
