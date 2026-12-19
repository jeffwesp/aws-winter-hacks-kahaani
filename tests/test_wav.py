import wave
from io import BytesIO

import pytest
from conftest import make_wav
from shared.wavsplit import split_wav, validate_wav


def frames(data):
    with wave.open(BytesIO(data)) as w:
        return w.getnframes(), w.readframes(w.getnframes())


def test_split_exact_frames_and_lossless_concat():
    src = make_wav(10)
    a, b = split_wav(src, 4.82)
    na, ra = frames(a)
    nb, rb = frames(b)
    assert (na, nb) == (77120, 82880)
    assert ra + rb == frames(src)[1]


def test_split_rejects_bad_input():
    with pytest.raises(ValueError):
        split_wav(make_wav(10, rate=44100), 4)
    with pytest.raises(ValueError):
        split_wav(make_wav(10), 0)
    with pytest.raises(ValueError):
        split_wav(make_wav(10), 10)


def test_validate_wav_rules():
    assert validate_wav(make_wav(5)) == 80000
    with pytest.raises(ValueError):
        validate_wav(b"RIFFnotawav")
    with pytest.raises(ValueError):
        validate_wav(make_wav(46))
    with pytest.raises(ValueError):
        validate_wav(make_wav(5, channels=2))
