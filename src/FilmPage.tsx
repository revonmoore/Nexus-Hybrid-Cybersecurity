import { useState } from "react";
import "./monitor.css";
import PageHero from "./PageHero";
import { asset } from "./base";

const FILM_URL = asset("/media/security-operations-film.mp4");

export function FilmPage() {
  const [missing, setMissing] = useState(false);
  return (
    <div className="nm">
      <PageHero title="The Last Lantern" sub="A short animated film made with AI. A small masked wanderer carries the last lantern through the dark." />
      <div className="nm-wrap">
        <div className="nm-card" style={{ padding: 14, marginBottom: 16 }}>
          {missing ? (
            <p style={{ margin: 0, padding: 20 }}>The film file could not be loaded. Reload the page, and if it still does not play, the file has not been added to this copy of the site.</p>
          ) : (
            <video
              src={FILM_URL}
              controls
              playsInline
              preload="metadata"
              style={{ width: "100%", borderRadius: 8, background: "#000" }}
              onError={() => setMissing(true)}
            />
          )}
        </div>
        <div className="nm-card" style={{ padding: 18 }}>
          <p style={{ margin: 0, lineHeight: 1.7 }}>
            About two and a half minutes. The story is told in captions that are part of the picture, so there is nothing to switch on. The pictures and motion were generated with Google Flow, and the story, script and edit were put together for this site.
          </p>
        </div>
      </div>
    </div>
  );
}
