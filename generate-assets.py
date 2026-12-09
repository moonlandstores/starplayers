from PIL import Image,ImageDraw,ImageFont,ImageFilter
from pathlib import Path
import math,random
P=Path('frontend/public/images/chicken');P.mkdir(parents=True,exist_ok=True)
src=Image.open(P/'chicken-original-sheet.png').convert('RGBA')
names=['idle','jump','walk-01','walk-02','walk-03','walk-04','surprised','roasted']
for i,n in enumerate(names):
 x=i%4;y=i//4;im=src.crop((round(x*src.width/4),round(y*src.height/2),round((x+1)*src.width/4),round((y+1)*src.height/2)));im=im.crop(im.getbbox());im.thumbnail((350,350),Image.Resampling.LANCZOS);out=Image.new('RGBA',(400,400));out.alpha_composite(im,((400-im.width)//2,385-im.height));out.save(P/f'chicken-{n}.png');out.save(P/f'chicken-{n}.webp',quality=88)
font=lambda n:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',n)
def new(w,h):return Image.new('RGBA',(w,h))
def save(im,n):im.save(P/(n+'.png'));im.save(P/(n+'.webp'),quality=87)
for n,colors in [('multiplier-inactive',('#343951','#4c5483','#656fa8')),('multiplier-next',('#3c4370','#5966aa','#8797ef')),('multiplier-active-green',('#126c39','#258b45','#57db76')),('multiplier-lost-red',('#711e3a','#aa2549','#ed5477')),('golden-coin',('#8b4811','#d89518','#ffdd63'))]:
 im=new(256,256);d=ImageDraw.Draw(im);d.ellipse((6,9,250,253),fill='#202438');d.ellipse((12,8,244,240),fill=colors[0]);d.ellipse((20,16,236,232),fill=colors[2]);d.ellipse((32,28,224,220),fill=colors[0]);d.ellipse((41,37,215,211),fill=colors[1]);d.arc((24,20,232,228),190,305,fill='#ffffff80',width=8)
 if n=='golden-coin':d.text((128,125),'★',font=font(88),anchor='mm',fill='#ffe7a3',stroke_width=2,stroke_fill='#a66413')
 save(im,n)
im=new(240,180);d=ImageDraw.Draw(im);d.rounded_rectangle((20,16,220,193),radius=99,fill='#292d45',outline='#202337',width=10);d.rounded_rectangle((37,30,203,186),radius=82,fill='#414765');
for x in range(54,200,23):d.rounded_rectangle((x,45+int(abs(x-120)*.4),x+13,178),radius=7,fill='#23273a')
d.rounded_rectangle((5,161,235,179),radius=8,fill='#686e94');save(im,'road-vent')
im=new(220,440);d=ImageDraw.Draw(im);d.rounded_rectangle((15,10,205,490),radius=95,fill='#212536',outline='#1b1e2d',width=10);d.rounded_rectangle((30,25,190,480),radius=80,fill='#151824',outline='#3a3f57',width=7);save(im,'road-entrance')
im=new(256,512);d=ImageDraw.Draw(im);d.rectangle((0,0,256,512),fill='#3e425f');d.rounded_rectangle((20,28,83,63),radius=12,fill='#373b55');d.rounded_rectangle((145,123,220,160),radius=12,fill='#363a55');d.rounded_rectangle((28,365,96,407),radius=13,fill='#373b55');save(im,'road-background');save(im,'road-lane')
im=new(256,45);d=ImageDraw.Draw(im);d.rectangle((0,0,256,45),fill='#303345');d.rectangle((0,0,256,5),fill='#202334');d.rectangle((0,5,126,38),fill='#393c4e');save(im,'road-sidewalk')
im=new(256,80);d=ImageDraw.Draw(im);d.ellipse((18,18,238,62),fill=(4,8,17,140));save(im.filter(ImageFilter.GaussianBlur(9)),'chicken-shadow')
im=new(160,200);d=ImageDraw.Draw(im);d.ellipse((15,8,145,190),fill='#d48b0b',outline='#ffda56',width=7);d.ellipse((25,13,135,169),fill='#ffc936');d.ellipse((46,23,90,69),fill='#fff1a0');save(im,'golden-egg')
# Original procedural flame sprites; 16 phases, alpha composited organic shapes.
for name,large in [('fire-small-spritesheet',False),('fire-large-spritesheet',True),('smoke-spritesheet',False)]:
 sheet=new(4*128,4*256)
 for i in range(16):
  f=new(128,256);d=ImageDraw.Draw(f);phase=i/15;h=(190 if large else 125)*(.45+.55*math.sin(math.pi*phase));rng=random.Random(i+39)
  if name.startswith('smoke'):
   for k in range(8):
    x=64+math.sin(k+i*.7)*17;y=215-k*19-i*2;r=12+k*2;d.ellipse((x-r,y-r,x+r,y+r),fill=(130,139,156, max(0,110-k*10)))
   f=f.filter(ImageFilter.GaussianBlur(5))
  else:
   for k,col in enumerate([(215,38,18,230),(255,99,12,255),(255,184,26,255),(255,245,158,255)]):
    w=59-k*12;hh=h*(1-k*.18);pts=[(64-w,245),(64-w*.8,230-hh*.35),(64-w*.6,240-hh*.7),(64-w*.1,240-hh),(64+w*.12,240-hh*.55),(64+w*.54,240-hh*.82),(64+w*.84,230-hh*.3),(64+w,245)];d.polygon(pts,fill=col)
   for k in range(12):
    x=rng.randrange(10,118);y=rng.randrange(max(0,int(240-h)),235);d.ellipse((x,y,x+2,y+5),fill=(255,195,55,200))
  sheet.alpha_composite(f,((i%4)*128,(i//4)*256))
 save(sheet,name)
im=new(32,32);d=ImageDraw.Draw(im);d.ellipse((3,3,29,29),fill=(255,150,15,70));d.ellipse((10,7,23,24),fill='#ffca32');d.ellipse((13,10,20,20),fill='#fff1a1');save(im,'fire-spark')
im=new(800,180);d=ImageDraw.Draw(im);egg=Image.open(P/'golden-egg.png');egg.thumbnail((100,130));im.alpha_composite(egg,(0,22));d.text((110,28),'CHICKEN ROAD',font=font(65),fill='white',stroke_width=1,stroke_fill='#1f2333');d.text((114,111),'S T A R P L A Y E R S',font=font(26),fill='#f8d06c');save(im,'chicken-road-logo')
im=new(900,240);d=ImageDraw.Draw(im);d.text((450,115),'STARPLAYERS',font=font(92),anchor='mm',fill='#ffdc74',stroke_width=2,stroke_fill='#8e5619');save(im,'starplayers-loading-logo')
im=new(900,600);d=ImageDraw.Draw(im)
for y in range(600):d.line((0,y,900,y),fill=(20+y//18,28+y//16,53+y//12))
for x in range(30,900,185):
 for y in range(0,450,60):d.rectangle((x,y,x+6,y+32),fill='#7982a5')
for x in [390,620,820]:
 tok=Image.open(P/'golden-coin.png' if x==390 else P/'multiplier-active-green.png');tok.thumbnail((160,160));im.alpha_composite(tok,(x-80,85));
ch=Image.open(P/'chicken-idle.png');ch.thumbnail((420,420));im.alpha_composite(ch,(10,110));d.rectangle((0,455,900,600),fill='#151d2d');d.text((35,475),'Chicken Road',font=font(76),fill='#fff4d1',stroke_width=2,stroke_fill='#151d2d');save(im,'game-thumbnail');im.save(P.parent/'lobby-chicken.webp',quality=92)
