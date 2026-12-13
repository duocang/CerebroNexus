// The glyphs the old Viewer drew with Font Awesome, as inline SVG: no icon font
// to load. `Icon` draws one in place; `IconSprite` makes them all available once
// to markup that R writes (`<svg class="cnx-icon"><use href="#cnx-icon-tag"/></svg>`).
import type { VNode } from "preact";
import { ICON_PATHS } from "./icons";

export interface IconProps {
  name: string;
  class?: string;
}

export function Icon({ name, class: extra }: IconProps): VNode | null {
  const icon = ICON_PATHS[name];
  if (icon === undefined) return null;
  return (
    <svg class={extra === undefined ? "cnx-icon" : `cnx-icon ${extra}`} viewBox={icon[0]} aria-hidden="true" focusable="false" data-icon={name}>
      <path d={icon[1]} />
    </svg>
  );
}

/** Every glyph as a `<symbol id="cnx-icon-NAME">`, put into the page once by the shell. */
export function IconSprite(): VNode {
  return (
    <svg class="cnx-sprite" aria-hidden="true" focusable="false">
      {Object.entries(ICON_PATHS).map(([name, [box, path]]) => (
        <symbol key={name} id={`cnx-icon-${name}`} viewBox={box}>
          <path d={path} />
        </symbol>
      ))}
    </svg>
  );
}
