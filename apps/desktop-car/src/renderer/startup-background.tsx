import { useEffect, useRef, useState } from "react";
import { Button } from "@claw-apps/ui";
import poster from "../../assets/startup-sedan-poster.jpg";
import clip from "../../assets/startup-sedan.mp4";
import "./startup-background.css";

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
type Playback = "initial" | "playing" | "paused" | "unavailable";

export function CarStartupBackground() {
  const [reducedMotion, setReducedMotion] = useState(() => matchMedia(reducedMotionQuery).matches);
  const [playback, setPlayback] = useState<Playback>("initial");
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const query = matchMedia(reducedMotionQuery);
    const sync = (event: MediaQueryListEvent) => {
      setReducedMotion(event.matches);
      setPlayback("initial");
    };
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  function togglePlayback() {
    const current = video.current;
    if (!current) return;
    if (current.paused) {
      void current.play().catch(() => setPlayback("unavailable"));
    } else {
      current.pause();
    }
  }

  return (
    <>
      <div className="car-startup-background" aria-hidden="true">
        <img className="car-startup-background__media" src={poster} alt="" />
        {/* 减弱动效开启或视频解码失败时，保留静态封面。 */}
        {!reducedMotion && playback !== "unavailable" && (
          <video
            ref={video}
            className="car-startup-background__media"
            src={clip}
            poster={poster}
            autoPlay
            muted
            loop
            playsInline
            disablePictureInPicture
            onCanPlay={(event) => setPlayback(event.currentTarget.paused ? "paused" : "playing")}
            onPlay={() => setPlayback("playing")}
            onPause={() => setPlayback("paused")}
            onError={() => setPlayback("unavailable")}
          />
        )}
      </div>
      {!reducedMotion && (playback === "playing" || playback === "paused") && (
        <Button
          type="button"
          variant="secondary"
          className="car-startup-background__toggle"
          onClick={togglePlayback}
        >
          {playback === "playing" ? "暂停动效" : "播放动效"}
        </Button>
      )}
    </>
  );
}
