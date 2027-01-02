"""The songs on the Sigma's radio, as a lead sheet: key tunes, chords and form. band.py has them played.

One chord a bar, or two with a slash. Melodies are note:beats, a bar between each |, r is a rest; a section without a
melody is left to the band. fb is the length of a beat in frames of 1/25 s, so beats fall exactly on the model's grid.
Form: I intro, V verse, C chorus, S solo over the verse, B bridge, O the chorus again while the song fades.
"""
SOFT = '1970s soft rock, warm rhodes electric piano, strummed acoustic guitar, round electric bass, relaxed live drums, clean studio recording, '
DISCO = '1970s disco, four on the floor live drums, open hi-hat, octave electric bass, lush string section, wah rhythm guitar, clean studio recording, '
FUNK = '1970s funk, tight live drums, syncopated finger bass, clavinet, horn section stabs, wah guitar, clean studio recording, '
LOUNGE = '1960s and 1970s easy listening lounge, upright bass, brushed drums, vibraphone, nylon string guitar, clean studio recording, '
GLAM = '1970s glam rock, stomping live drums, handclaps, crunchy electric guitars, electric bass, boogie piano, clean studio recording, '
NIGHT = 'late night slow jazz ballad, rhodes electric piano, upright bass, soft brushed drums, smoky and lonely, clean studio recording, '
TOY = 'antique mechanical music box, tines and clockwork, celesta, dreamy and slightly eerie lullaby, '

SONGS = [
 # ---- 96.9 Mountain Soft Rock
 dict(id='soft1', st='soft', name='Pinnacle Road', fb=20, style=SOFT + 'mellow electric guitar melody',
  V='Cmaj7 Em7 Fmaj7 G7sus4 Am7 Em7 Fmaj7 G7', C='Fmaj7 G7 Em7 Am7 Dm7 G7 Cmaj7 C7', B='Bbmaj7 Fmaj7 Abmaj7 G7sus4', form='IVCVCSCO',
  mC='a4:1 c5:1 e5:1.5 d5:.5|d5:1.5 b4:.5 g4:2|g4:1 b4:1 d5:1.5 c5:.5|c5:3 r:1|f5:1 e5:1 d5:1 c5:1|b4:1.5 c5:.5 d5:2|e5:3 d5:1|c5:3 r:1'),
 dict(id='soft2', st='soft', name='The Long Way to Snug', fb=18, style=SOFT + 'soft flute melody and warm backing strings',
  V='Dmaj7 Gmaj7 Dmaj7 Gmaj7 Bm7 F#m7 Gmaj7 A7sus4', C='Gmaj7 A7 F#m7 Bm7 Em7 A7 Dmaj7 D7', B='Em7 F#m7 Gmaj7 A7sus4', form='IVCVCBSCO',
  mC='b4:1.5 d5:.5 f#5:2|e5:1 c#5:1 a4:2|a4:1.5 c#5:.5 e5:1 d5:1|d5:3 r:1|g5:1 f#5:1 e5:1 d5:1|c#5:1.5 d5:.5 e5:2|f#5:4|r:2 a4:1 c5:1'),
 dict(id='soft3', st='soft', name='Everybody Left the Porch Light On', fb=22, style=SOFT + 'slow ballad, grand piano, tender saxophone melody',
  V='Fmaj7 C/Bb Gm7 C7 Am7 Dm7 Gm7 C7sus4', C='Bbmaj7 C7 Am7 Dm7 Gm7 C7 Fmaj7 F7', B='Dbmaj7 Abmaj7 Gm7 C7sus4', form='IVCVCSO',
  mC='d5:2 f5:1 a5:1|g5:3 e5:1|e5:1.5 f5:.5 g5:1 e5:1|f5:3 r:1|d5:1 bb4:1 d5:1 f5:1|e5:1.5 d5:.5 c5:2|a4:4|r:4'),
 # ---- 92.1 Derwent Disco
 dict(id='disco1', st='disco', name='Mirrorball on Mawson Place', fb=12, style=DISCO + 'driving energetic kick drum on every beat, soaring string melody',
  V='Am7 Am7 Dm7 Dm7 Fmaj7 Fmaj7 E7sus4 E7', C='Dm7 G7 Cmaj7 Fmaj7 Bm7b5 E7 Am7 A7', B='Fmaj7 G7 Em7 Am7 Fmaj7 G7 E7sus4 E7', form='IIVVCCBVCCSCCO',
  mC='a5:1.5 f5:.5 d5:2|b5:1.5 g5:.5 d5:2|g5:1.5 e5:.5 c5:2|a5:1 g5:1 f5:1 e5:1|f5:1.5 d5:.5 b4:2|e5:1 f5:1 g#5:1 b5:1|a5:4|r:2 e5:1 g5:1'),
 dict(id='disco2', st='disco', name='Seven Minutes to Midnight Shopping', fb=13, style=DISCO + 'funky clavinet, bright horn section melody',
  V='Gm7 Gm7 C9 C9 Gm7 Gm7 C9 C9', C='Ebmaj7 F7 Dm7 Gm7 Ebmaj7 F7 Gm7 Gm7', B='Cm7 Dm7 Ebmaj7 F7', form='IVVCCVCCBSCCO',
  mC='g5:.5 r:.5 g5:.5 f5:.5 d5:2|c5:.5 r:.5 c5:.5 d5:.5 f5:2|f5:.5 r:.5 f5:.5 d5:.5 c5:1 a4:1|bb4:3 r:1|g5:.5 r:.5 g5:.5 f5:.5 d5:2|c5:1 d5:1 f5:1 a5:1|g5:4|r:4'),
 dict(id='disco3', st='disco', name='Satin Overalls', fb=12, style=DISCO + 'electric piano, sparkling vibraphone and flute melody, happy',
  V='Dmaj7 Bm7 Em7 A7 Dmaj7 Bm7 Em7 A7', C='Gmaj7 F#m7 Em7 A7 Gmaj7 F#m7 Em7/A7 Dmaj7', B='Bbmaj7 C7 Bbmaj7 A7sus4', form='IIVVCCVCCBSCCO',
  mC='b5:1 a5:.5 f#5:.5 d5:2|c#5:1 e5:1 a5:2|g5:1 f#5:.5 e5:.5 b4:2|c#5:1 d5:1 e5:2|b5:1 a5:.5 f#5:.5 d5:2|c#5:1 e5:1 a5:2|g5:1 f#5:1 e5:1 c#5:1|d5:3 r:1'),
 # ---- 101.3 Sandy Bay Funk
 dict(id='funk1', st='funk', name='Casino Carpark', fb=15, style=FUNK + 'organ, tight saxophone and trumpet melody',
  V='E9 E9 E9 E9 E9 E9 A9 E9', C='A9 A9 E9 E9 C9 B7 E9 E9', B='Cmaj7 D7 Cmaj7 B7', form='IVCVCBSVCO',
  mC='r:.5 e5:.5 g5:.5 e5:.5 d5:.5 b4:.5 r:1|e5:1 g5:.5 e5:.5 r:2|r:.5 b4:.5 d5:.5 e5:.5 g5:1 e5:1|d5:.5 b4:.5 a4:.5 b4:.5 r:2|c5:.5 r:.5 c5:.5 e5:.5 g5:1 bb5:1|a5:.5 r:.5 a5:.5 f#5:.5 d#5:2|e5:2 r:2|r:4'),
 dict(id='funk2', st='funk', name='Fish Van', fb=16, style=FUNK + 'greasy slow groove, hammond organ melody',
  V='Dm7 Dm7 G9 G9 Dm7 Dm7 G9 G9', C='Bbmaj7 C7 Dm7 Dm7 Bbmaj7 C7 A7 Dm7', B='Gm7 Am7 Bbmaj7 A7', form='IVCVSCBVCO',
  mC='d5:1 f5:.5 d5:.5 c5:1 bb4:1|c5:1 e5:.5 c5:.5 g4:2|a4:.5 c5:.5 d5:1.5 f5:.5 d5:1|r:4|d5:1 f5:.5 g5:.5 a5:1 f5:1|g5:1 e5:.5 c5:.5 g5:2|a5:1 g5:.5 e5:.5 c#5:2|d5:3 r:1'),
 dict(id='funk3', st='funk', name='Detective at Nutgrove Beach', fb=14, style='1970s television detective theme, ' + FUNK + 'bongos, flute and brass melody',
  V='Cm7 Cm7 F9 F9 Cm7 Cm7 Abmaj7 G7', C='Fm7 Bb7 Ebmaj7 Abmaj7 Dm7b5 G7 Cm7 Cm7', B='Abmaj7 Bb7 Abmaj7 G7sus4', form='IVVCVCBSCO',
  mC='c5:1.5 eb5:.5 ab5:2|f5:1.5 d5:.5 bb4:2|bb4:1.5 d5:.5 g5:2|eb5:1.5 c5:.5 ab4:2|ab4:1 c5:1 f5:1 ab5:1|g5:1.5 f5:.5 d5:1 b4:1|c5:4|r:4'),
 # ---- 89.7 Battery Point Lounge
 dict(id='lounge1', st='lounge', name='Arthur Circus, Twice Round', fb=14, style=LOUNGE + 'bossa nova, flute melody',
  V='Dm9 G13 Cmaj7 A7 Dm9 G13 Cmaj7 Cmaj7', C='Fm7 Bb9 Ebmaj7 Cm7 Dm7 G7 Cmaj7 A7', B='Em7 A7 Dm7 G7', form='IVCVCSVCO',
  mC='c5:1.5 ab4:.5 c5:1 eb5:1|d5:1.5 c5:.5 bb4:2|g4:1.5 bb4:.5 d5:1 f5:1|eb5:3 r:1|f5:1.5 e5:.5 d5:1 a4:1|b4:1.5 d5:.5 f5:2|e5:4|r:2 c#5:1 e5:1'),
 dict(id='lounge2', st='lounge', name='A Sherry with the Harbourmaster', fb=13, style=LOUNGE + 'swinging small jazz combo, vibraphone melody, walking bass',
  V='Fmaj7 Dm7 Gm7 C7 Am7 D7 Gm7 C7', C='Bbmaj7 Bb6 Am7 D7 Gm7 C7 Fmaj7 F7', B='Cm7 F7 Bbmaj7 Ebmaj7', form='IVVCVCSSCO',
  mC='d5:1 f5:.5 d5:.5 a5:2|g5:1 f5:.5 d5:.5 bb4:2|c5:1 e5:.5 c5:.5 g5:2|f#5:1 e5:1 d5:2|bb4:1 d5:.5 f5:.5 a5:1 g5:1|e5:1 d5:.5 c5:.5 bb4:2|a4:3 c5:1|r:4'),
 dict(id='lounge3', st='lounge', name='The Revolving Restaurant', fb=16, style='orchestral easy listening, ' + LOUNGE + 'lush strings, trumpet with mute melody',
  V='Ebmaj7 Cm7 Fm7 Bb7 Gm7 C7 Fm7 Bb7', C='Abmaj7 Bb7 Gm7 Cm7 Fm7 Bb7 Ebmaj7 Eb7', B='Bmaj7 F#maj7 Abm7 Bb7', form='IVCVCBCO',
  mC='c5:2 eb5:1 g5:1|f5:3 d5:1|d5:1.5 f5:.5 bb5:1 g5:1|eb5:3 r:1|c5:1 eb5:1 ab5:1 g5:1|f5:1.5 eb5:.5 d5:2|eb5:4|r:4'),
 # ---- 105.7 Glam 105
 dict(id='glam1', st='glam', name='Platform Boots on Liverpool Street', fb=12, style=GLAM + 'catchy distorted lead guitar melody',
  V='A A D A A A E E', C='D A E A D A E E', B='F#m D F#m E', form='IVVCCVCCBSCCO',
  mC='f#5:1 f#5:1 a5:1 f#5:1|e5:2 c#5:2|b4:1 b4:1 d5:1 b4:1|c#5:3 r:1|f#5:1 f#5:1 a5:1 f#5:1|e5:2 a5:2|g#5:1 f#5:1 e5:1 d5:1|e5:3 r:1'),
 dict(id='glam2', st='glam', name='Glitter in the Gearbox', fb=11, style=GLAM + 'fast boogie, honking saxophone melody',
  V='G G C G G G D D', C='C G D G C G A7 D7', B='Em C Em D', form='IVVCCVCCSBCCO',
  mC='e5:1 g5:1 e5:1 c5:1|d5:2 b4:2|a4:1 d5:1 f#5:1 a5:1|g5:3 r:1|e5:1 g5:1 e5:1 c5:1|d5:2 g5:2|e5:1 c#5:1 e5:1 g5:1|f#5:3 r:1'),
 dict(id='glam3', st='glam', name='Your Mum Likes the Drummer', fb=14, style=GLAM + 'heavy slow stomp, two lead guitars melody',
  V='E E G A E E G A', C='A E B7 E A E B7 B7', B='C#m A C#m B7', form='IVCVCBSCO',
  mC='c#5:1 e5:1 a5:2|g#5:1 e5:1 b4:2|d#5:1 f#5:1 a5:1 f#5:1|g#5:3 r:1|c#5:1 e5:1 a5:2|g#5:1 b5:1 e5:2|f#5:1 e5:1 d#5:1 b4:1|b4:2 d#5:2'),
 # ---- 88.3 Nobody, After Midnight
 dict(id='night1', st='night', name='Tasman Bridge, 3 A.M.', fb=24, style=NIGHT + 'muted trumpet melody',
  V='Cm9 Abmaj7 Fm9 G7 Cm9 Abmaj7 Dm7b5 G7', C='Abmaj7 Gm7 Fm7 Ebmaj7 Dm7b5 G7 Cm9 C7', B='Fm7 Bb7 Ebmaj7 G7', form='IVCSCO',
  mC='c5:2 eb5:1 g5:1|f5:3 d5:1|eb5:1.5 c5:.5 ab4:2|g4:3 r:1|f5:2 d5:1 c5:1|b4:1.5 d5:.5 f5:2|eb5:4|r:4'),
 dict(id='night2', st='night', name='One Light on in Glebe', fb=25, style=NIGHT + 'tenor saxophone melody, breathy',
  V='Fmaj7 Em7/A7 Dm7 G9 Gm7 C7 Fmaj7 C7sus4', C='Bbmaj7 Bbm6 Am7 D7 Gm7 C7 Fmaj7 F7', B='Dbmaj7 Gbmaj7 Gm7 C7', form='IVCSCO',
  mC='d5:2 f5:1 a5:1|g5:2.5 f5:.5 db5:1|c5:1.5 e5:.5 g5:2|f#5:3 r:1|bb4:1 d5:1 f5:1 a5:1|g5:1.5 f5:.5 e5:2|c5:4|r:4'),
 dict(id='night3', st='night', name='The Sea Has Stopped', fb=26, style=NIGHT + 'glowing ambient strings, distant flugelhorn melody, very slow and dreamlike',
  V='Dbmaj7 Dbmaj7 Gbmaj7 Gbmaj7 Ebm9 Ab7sus4 Dbmaj7 Dbmaj7', C='Gbmaj7 Ab7 Fm7 Bbm7 Ebm7 Ab7 Dbmaj7 Dbmaj7', B='Amaj7 Emaj7 Gbmaj7 Ab7sus4', form='IVCSO',
  mC='bb4:2 db5:2|c5:3 eb5:1|eb5:2 ab4:2|db5:4|gb5:2 f5:1 eb5:1|c5:2 eb5:2|f5:4|r:4'),
 # ---- 99.1 The Winding Hour
 dict(id='toy1', st='toy', name='The Key in Her Back', fb=15, drums=0, style=TOY + 'waltzing porcelain doll',
  V='C G7 C F C G7 C C', C='F C G7 C F C D7 G7', B='Am Em Am G7', form='IVCVBCVCO',
  mV='e5:1 g5:1 c6:2|b5:1 d6:1 g5:2|e5:1 g5:1 c6:1 e6:1|a5:3 r:1|g5:1 c6:1 e6:2|d6:1 b5:1 g5:2|c6:4|r:4',
  mC='a5:1 c6:1 f6:2|e6:1 c6:1 g5:2|f5:1 b5:1 d6:2|c6:3 r:1|a5:1 c6:1 f6:2|e6:1 g6:1 c6:2|d6:1 c6:1 a5:1 f#5:1|g5:4'),
 dict(id='toy2', st='toy', name='Shop Window, After Closing', fb=17, drums=0, style=TOY + 'minor key, toy piano, haunted carousel',
  V='Am E7 Am Dm Am E7 Am Am', C='Dm Am E7 Am F C B7 E7', B='F Fm C E7', form='IVCVBCVO',
  mV='a5:1 c6:1 e6:2|d6:1 b5:1 g#5:2|a5:1 b5:1 c6:1 e6:1|f6:3 r:1|e6:1 c6:1 a5:2|g#5:1 b5:1 e6:2|a5:4|r:4',
  mC='f6:1 d6:1 a5:2|e6:1 c6:1 a5:2|b5:1 d6:1 g#5:2|a5:3 r:1|a5:1 c6:1 f6:2|g6:1 e6:1 c6:2|d#6:1 f#6:1 b5:2|e6:4'),
 dict(id='toy3', st='toy', name='Lullaby for a Streetlamp', fb=19, drums=0, style=TOY + 'glass bells and soft harmonium, slow and tender',
  V='D A7 Bm G D A7 D D', C='G D Em A7 G D A7 D', B='Bm F#m G A7', form='IVCVBCO',
  mV='f#5:2 a5:1 d6:1|c#6:2 a5:2|b5:1 d6:1 f#6:2|b5:3 r:1|a5:1 d6:1 f#6:2|e6:1 c#6:1 a5:2|d6:4|r:4',
  mC='b5:1 d6:1 g6:2|f#6:1 d6:1 a5:2|g5:1 b5:1 e6:2|c#6:3 r:1|b5:1 d6:1 g6:2|f#6:2 a5:2|g5:1 e5:1 c#6:2|d6:4'),
]

NOTE = dict(c=0, d=2, e=4, f=5, g=7, a=9, b=11)
QUAL = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'maj7': (0, 4, 7, 11), 'm7': (0, 3, 7, 10), '9': (0, 4, 10, 14), 'm9': (0, 3, 10, 14),
        '13': (0, 4, 10, 21), '6': (0, 4, 7, 9), 'm6': (0, 3, 7, 9), '7sus4': (0, 5, 7, 10), 'm7b5': (0, 3, 6, 10)}

def pitch(s):
    """'f#' or 'Bb' to a pitch class and the rest of the string."""
    p = NOTE[s[0].lower()]; s = s[1:]
    while s and s[0] in '#b': p += 1 if s[0] == '#' else -1; s = s[1:]
    return p % 12, s

def voicing(name, near):
    """A close voicing around middle C, each chord moving as little as it can from the last one."""
    r, q = pitch(name); pcs = [(r + i) % 12 for i in QUAL[q]]; best = None
    for low in range(50, 62):
        v = sorted(low + (p - low) % 12 for p in pcs); cost = abs(sum(v) / len(v) - (sum(near) / len(near) if near else 59)) + .15 * abs(v[0] - 54)
        if best is None or cost < best[0]: best = (cost, v)
    bass = 36 + (r + 4) % 12 - 4
    return best[1], bass if bass >= 33 else bass + 12

def score(song):
    """Every bar of the song: section, [(chord notes, bass note, beats)], melody [(beat, note, beats)]."""
    bars, near = [], None
    for k, sec in enumerate(song['form']):
        src = {'I': 'V', 'S': 'V', 'O': 'C'}.get(sec, sec); ch = song[src].split(); mel = song.get('m' + src) if sec not in 'IS' else None
        if sec == 'I': ch = ch[:4]
        mb = mel.split('|') if mel else []
        for i, c in enumerate(ch):
            parts = c.split('/'); cs = []
            for p in parts: v, b = voicing(p, near); near = v; cs.append((v, b, 4 / len(parts)))
            t, ms = 0., []
            for tok in (mb[i].split() if mb else []):
                n, d = tok.split(':'); d = float(d)
                if n != 'r': p, o = pitch(n); ms.append((t, p + 12 * (int(o) + 1), d))
                t += d
            assert not mb or abs(t - 4) < 1e-6, (song['id'], sec, i, t)
            bars.append((sec, cs, ms))
    return bars

if __name__ == '__main__':
    for s in SONGS: n = len(score(s)); print(s['id'], n, 'bars', round(n * 4 * s['fb'] / 25), 's', s['name'])
    print(len(SONGS), 'songs', round(sum(len(score(s)) * 4 * s['fb'] / 25 for s in SONGS) / 60, 1), 'min')
