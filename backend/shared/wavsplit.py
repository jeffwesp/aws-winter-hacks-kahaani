"""WAV validation and cutting for mono 16-bit PCM @ 16 kHz recordings."""
from io import BytesIO
import wave

RATE = 16000
MAX_SECONDS = 45
MAX_FRAMES = MAX_SECONDS * RATE
MAX_BYTES = 44 + MAX_FRAMES * 2 + 1024  # header + samples + slack for extra chunks


def validate_wav(data: bytes) -> int:
    """Return the frame count of a valid mono PCM16 16 kHz WAV, else ValueError."""
    try:
        with wave.open(BytesIO(data), "rb") as src:
            fmt = (src.getnchannels(), src.getsampwidth(), src.getframerate())
            if fmt != (1, 2, RATE) or src.getcomptype() != "NONE":
                raise ValueError("Expected mono PCM16 at 16 kHz")
            n = src.getnframes()
            if n <= 0 or n > MAX_FRAMES:
                raise ValueError("Recording must be between 0 and 45 seconds")
            raw = src.readframes(n)
            if len(raw) != 2 * n:
                raise ValueError("Truncated WAV")
            return n
    except (wave.Error, EOFError) as exc:
        raise ValueError(f"Not a valid WAV file: {exc}") from exc


def split_wav(data, seconds):
    with wave.open(BytesIO(data), "rb") as src:
        fmt = (src.getnchannels(), src.getsampwidth(), src.getframerate())
        if fmt != (1, 2, 16000) or src.getcomptype() != "NONE":
            raise ValueError("Expected mono PCM16 at 16 kHz")
        n = src.getnframes()
        k = round(seconds * 16000)
        if not (0 < k < n <= 45 * 16000):
            raise ValueError("Invalid split or duration")
        raw = src.readframes(n)
        if len(raw) != 2 * n:
            raise ValueError("Truncated WAV")

    def encode(frames):
        out = BytesIO()
        with wave.open(out, "wb") as dst:
            dst.setparams((1, 2, 16000, 0, "NONE", ""))
            dst.writeframes(frames)
        return out.getvalue()

    return encode(raw[:2 * k]), encode(raw[2 * k:])


def duration_ms(frames: int) -> int:
    return round(frames * 1000 / RATE)
