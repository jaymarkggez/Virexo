export const audioBitrates = ["96", "128", "192", "256", "320"] as const;
export type AudioBitrate = typeof audioBitrates[number];

export type AudioEdit = {
  start: number;
  end: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
};

export function validateAudioEdit(edit: AudioEdit | undefined, duration?: number) {
  if (duration === undefined || !Number.isFinite(duration) || duration <= 0) {
    return "The audio duration couldn’t be determined.";
  }
  if (!edit || !Number.isFinite(edit.start) || !Number.isFinite(edit.end)
    || edit.start < 0 || edit.end <= edit.start || edit.end > duration) {
    return "Choose a start and end within the audio duration. The end must come after the start.";
  }
  if (!Number.isFinite(edit.volume) || edit.volume < 0 || edit.volume > 200) {
    return "Volume must be between 0% and 200%.";
  }
  if (!Number.isFinite(edit.fadeIn) || !Number.isFinite(edit.fadeOut) || edit.fadeIn < 0 || edit.fadeOut < 0
    || edit.fadeIn + edit.fadeOut > edit.end - edit.start + 1e-9) {
    return "The fades must fit within the selected audio.";
  }
}

export function audioEditArguments(edit: AudioEdit) {
  const duration = edit.end - edit.start;
  const time = (seconds: number) => seconds.toFixed(9);
  const filters = [
    "asetpts=PTS-STARTPTS",
    "atrim=start=" + time(edit.start) + ":end=" + time(edit.end),
    "asetpts=PTS-STARTPTS",
  ];
  if (edit.volume !== 100) filters.push("volume=" + edit.volume / 100);
  if (edit.fadeIn) filters.push("afade=t=in:st=0:d=" + time(edit.fadeIn));
  if (edit.fadeOut) filters.push("afade=t=out:st=" + time(Math.max(0, duration - edit.fadeOut)) + ":d=" + time(edit.fadeOut));
  return ["-af", filters.join(","), "-t", time(duration)];
}

