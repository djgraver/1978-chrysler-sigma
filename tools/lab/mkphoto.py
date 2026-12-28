# mkphoto.py: cut the lamps, indicators and number plate out of the owner's photos, square them up and lay them out on one 1024 x 768 sheet.
#   python3 mkphoto.py <folder of photos> <out.jpg>
import sys,numpy as np,cv2
from PIL import Image,ImageOps
K,OUT=sys.argv[1:3]
op=lambda n:np.array(ImageOps.exif_transpose(Image.open(K+'/'+n)).convert('RGB'))
B,D,E,G=op('20261117_103606.jpg'),op('20261117_103627.jpg'),op('20261117_103638.jpg'),op('1000016390.webp')
S=np.zeros((768,1024,3),np.uint8); S[:]=(40,40,42)
def quad(im,q,x,y,w,h):
    """q: corners in the photo that go to the top left, top right, bottom right, bottom left of the cell"""
    M=cv2.getPerspectiveTransform(np.float32(q),np.float32([(0,0),(w,0),(w,h),(0,h)]))
    big=cv2.warpPerspective(im,np.diag([2,2,1.])@M,(w*2,h*2),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE); S[y:y+h,x:x+w]=cv2.resize(big,(w,h),interpolation=cv2.INTER_AREA)
at=lambda o,k,p:[(o[0]+x/k,o[1]+y/k) for x,y in p]
# four sealed beams, left to right as you face the car: centre and radius
for i,(c,l) in enumerate(zip([(1147,1205),(1373,1213),(2482,1213),(2698,1211)],[(198,208,154),(208,200,161),(197,197,151),(191,193,152)])):
    x,y,r=c[0]-110+l[0]*.55,c[1]-110+l[1]*.55,l[2]*.55; quad(B,[(x-r,y-r),(x+r,y-r),(x+r,y+r),(x-r,y+r)],i*256,0,256,256)
# corner lamps, inner edge first: the clear and amber left one, the faded right one
quad(G,at((1100,1360),2,[(62,130),(505,172),(733,628),(290,704)]),0,256,256,256)
quad(E,at((2160,1160),880/300,[(712,104),(374,142),(190,524),(546,558)]),256,256,256,256)
# right tail lamp, inner edge first (the left one is its mirror image)
D=np.clip((D/255.)**.80*1.18*255,0,255).astype(np.uint8)   # that side of the car was in shade
quad(D,at((1270,1290),2,[(64,78),(1064,142),(1126,458),(74,378)]),512,256,512,160)
# take the blue of the sky off the red and amber (not off the clear reversing lamp)
W=S[256:416,512:1024].astype(np.float32); W[:78]*=(1.10,.72,.58); W[82:,112:]*=(1.12,.98,.62); S[256:416,512:1024]=np.clip(W,0,255).astype(np.uint8)
# indicators in the front bumper, inner edge first
quad(B,at((1090,1400),520/230,[(480,45),(40,33),(62,185),(497,197)]),512,416,256,96)
quad(B,at((2540,1390),520/230,[(50,45),(477,32),(461,182),(34,200)]),768,416,256,96)
# number plate
f=540/1600; quad(B,[(x*f+1670,(y-400)*f+1420) for x,y in [(74,478),(1538,453),(1533,926),(79,966)]],0,512,768,256)
Image.fromarray(S).save(OUT,quality=83)
