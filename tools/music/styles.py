"""The style of each song, from words to the tokens the model reads (MusicCoCa).   python styles.py <out.json>"""
import json, sys
import magenta_rt.musiccoca as M
from songs import SONGS
m = M.MusicCoCa()
json.dump({s['id']: [int(x) for x in m.tokenize(m.embed(s['style'], use_mapper=True))] for s in SONGS}, open(sys.argv[1], 'w'))
