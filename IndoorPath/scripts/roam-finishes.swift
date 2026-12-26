import Foundation
import AVFoundation
import ImageIO
import UniformTypeIdentifiers
import CoreText
let W=1024,H=1024
let rgba=CGImageAlphaInfo.premultipliedLast.rawValue
let rgb=CGColorSpaceCreateDeviceRGB()
// Reconstruct the large displays as diffuse blocks of colour. Each rectangle
// is sampled in isolation so that adjacent door finishes and safety signs stay sharp.
func softenBoards(_ input:CGImage) -> CGImage {
    let upper = input.width == 1024
    precondition(input.height == 1024 && (upper || input.width == 2048))
    let rects = upper ? [
        [448,0,376,112], [448,112,214,144], [0,256,224,200],
        [912,256,112,144], [768,858,128,166]
    ] : [
        [768,0,512,256], [0,448,512,320], [512,448,384,256],
        [896,448,384,256], [1280,448,384,256], [1664,448,384,256],
        [512,704,128,320], [640,704,256,320], [1536,832,256,192]
    ]
    func surface(_ w:Int, _ h:Int) -> CGContext {
        let ctx = CGContext(data:nil, width:w, height:h, bitsPerComponent:8,
                            bytesPerRow:0, space:rgb, bitmapInfo:rgba)!
        ctx.interpolationQuality = .high
        return ctx
    }
    let result = surface(input.width, input.height)
    result.draw(input,in:CGRect(x:0,y:0,width:input.width,height:input.height))
    for a in rects {
        let local = input.cropping(to:CGRect(x:a[0],y:a[1],width:a[2],height:a[3]))!
        let w = max(9, 23*a[2]/max(a[2],a[3]))
        let h = max(8, 23*a[3]/max(a[2],a[3]))
        let preview = surface(w,h)
        preview.draw(local,in:CGRect(x:0,y:0,width:w,height:h))
        result.draw(preview.makeImage()!,in:CGRect(x:a[0],y:input.height-a[1]-a[3],width:a[2],height:a[3]))
    }
    return result.makeImage()!
}
func writeAtlas(_ input:CGImage, _ path:String, quality:Double) {
    let dest=URL(fileURLWithPath:path)
    let out=CGImageDestinationCreateWithURL(dest as CFURL,UTType.jpeg.identifier as CFString,1,nil)!
    CGImageDestinationAddImage(out,softenBoards(input),[kCGImageDestinationLossyCompressionQuality:quality] as CFDictionary)
    precondition(CGImageDestinationFinalize(out))
}
// Reuse a previously baked material sheet when the source video is offline.
if CommandLine.arguments.count == 4 && CommandLine.arguments[1] == "--soften" {
    let path=URL(fileURLWithPath:CommandLine.arguments[2])
    let source=CGImageSourceCreateWithURL(path as CFURL,nil)!
    writeAtlas(CGImageSourceCreateImageAtIndex(source,0,nil)!,CommandLine.arguments[3],quality:0.81)
    exit(0)
}

let target=CGContext(data:nil,width:W,height:H,bitsPerComponent:8,bytesPerRow:4*W,space:rgb,bitmapInfo:rgba)!
let pixels=target.data!.assumingMemoryBound(to:UInt32.self)
let root=FileManager.default.currentDirectoryPath+"/楼层资料/"
let paths=(FileManager.default.enumerator(atPath:root)!.allObjects as! [String]).filter{$0.hasSuffix(".MOV")}
func source(_ num:Int)->AVAssetImageGenerator{
    let gen=AVAssetImageGenerator(asset:AVURLAsset(url:URL(fileURLWithPath:root+paths.first{$0.hasSuffix("/IMG_"+String(num)+".MOV")}!)))
    gen.appliesPreferredTrackTransform=true
    gen.requestedTimeToleranceBefore = CMTime(seconds:0.02,preferredTimescale:600)
    gen.requestedTimeToleranceAfter = CMTime(seconds:0.02,preferredTimescale:600)
    return gen
}

// Bake UV islands only for architectural surfaces. Coordinates TL,TR,BR,BL.
func patch(_ time:Double,_ base:Double,_ dest:[Int],_ uv:[Double],_ gen:AVAssetImageGenerator) {
 let frame=try! gen.copyCGImage(at:CMTime(seconds:time,preferredTimescale:600),actualTime:nil)
 let s=Double(frame.width)/base
 let buf=CGContext(data:nil,width:frame.width,height:frame.height,bitsPerComponent:8,bytesPerRow:frame.width*4,space:rgb,bitmapInfo:rgba)!
 buf.draw(frame,in:CGRect(x:0,y:0,width:frame.width,height:frame.height))
 let src=buf.data!.assumingMemoryBound(to:UInt32.self)
 let dx=dest[0],dy=dest[1],w=dest[2],h=dest[3]
 for j in 0..<h {
    let v=Double(min(h-4,max(3,j))-3)/Double(h-7)
    for i in 0..<w {
      let u=Double(min(w-4,max(3,i))-3)/Double(w-7)
      func project(_ k:Int)->Int{
        let top = uv[k]*(1-u)+uv[k+2]*u
        let bottom = uv[k+6]*(1-u)+uv[k+4]*u
        return Int(((1-v)*top+v*bottom)*s)
      }
      let x=project(0),y=project(1)
      pixels[(dy+j)*W+dx+i]=src[y*frame.width+x]
    }
 }
}
// Rectified UV islands from static architectural features only. No full frames.
patch(32,1600,[0,0,448,256],[84,193,1346,23,1346,796,82,676],source(2183))
patch(270,640,[448,0,376,112],[197,17,555,26,555,133,198,111],source(2174))
patch(72,640,[448,112,214,144],[399,74,471,16,491,251,413,193],source(2182))
patch(38,640,[662,112,162,144],[391,8,497,6,482,116,385,116],source(2182))
patch(162,640,[824,0,200,256],[2,4,474,5,476,260,2,351],source(2181))
patch(150,640,[0,256,224,200],[385,35,636,0,638,357,386,313],source(2175))
patch(41,640,[224,256,112,256],[358,89,494,77,475,356,342,358],source(2182))
patch(285,640,[336,256,88,256],[173,2,294,1,279,347,180,284],source(2174))
patch(17,640,[424,256,160,256],[312,13,389,7,398,136,324,134],source(2182))
patch(165,640,[584,256,200,256],[154,3,460,4,456,322,170,359],source(2181))
patch(95,640,[784,256,128,200],[278,74,335,76,336,160,278,161],source(2178))
patch(38,640,[0,456,224,56],[348,202,471,214,471,224,348,213],source(2182))
patch(138,640,[912,256,112,144],[542,1,636,0,636,54,542,62],source(2181))
patch(168,640,[912,400,112,64],[128,56,273,61,270,145,123,135],source(2181))
patch(41,640,[784,456,128,56],[282,86,323,86,321,130,280,130],source(2182))
// IMG_2175 00:05–10, IMG_2178 00:02 and IMG_2183 00:11–14.
// Trace the permanent wall graphics on an orthographic plane. The return
// stair hides different halves of the print in the two camera directions.
func ink(_ value:Int,_ alpha:Double = 1)->CGColor{
    CGColor(red:Double(value>>16)/255,green:Double((value>>8)&255)/255,blue:Double(value&255)/255,alpha:alpha)
}
func text(_ s:String,_ x:Double,_ y:Double,_ size:Double,_ color:Int){
    let font=CTFontCreateWithName("PingFangSC-Semibold" as CFString,size,nil)
    let attrs:[NSAttributedString.Key:Any]=[NSAttributedString.Key(kCTFontAttributeName as String):font,NSAttributedString.Key(kCTForegroundColorAttributeName as String):ink(color)]
    let line=CTLineCreateWithAttributedString(NSAttributedString(string:s,attributes:attrs))
    target.textPosition=CGPoint(x:x,y:y)
    CTLineDraw(line,target)
}
func wave(_ a:[Double],_ c:Int){
    target.setFillColor(ink(c))
    target.beginPath()
    target.move(to:CGPoint(x:a[0],y:a[1]))
    for i in stride(from:2,to:a.count,by:6){
        target.addCurve(to:CGPoint(x:a[i+4],y:a[i+5]),control1:CGPoint(x:a[i],y:a[i+1]),control2:CGPoint(x:a[i+2],y:a[i+3]))
    }
    target.closePath()
    target.fillPath()
}
for i in [0,1]{
    target.saveGState()
    target.translateBy(x:Double(i*512),y:256)
    target.clip(to:CGRect(x:0,y:0,width:512,height:256))
    target.setFillColor(ink(0xf4f1ec))
    target.fill(CGRect(x:0,y:0,width:512,height:256))
    let blue=0x193770, red=0xb61d35
    for (x,y,r) in [(39.0,33.0,55.0),(121.0,13.0,32.0),(174.0,19.0,20.0)] {
        target.setLineWidth(r*0.39)
        for k in 0...1 {
            target.setStrokeColor(ink(k == 1 ? 0x748abd:0xe8ae99,0.48))
            target.addArc(center:CGPoint(x:x,y:y),radius:r,startAngle:Double(k)*3.14-0.28,endAngle:Double(k)*3.14+2.77,clockwise:false)
            target.strokePath()
        }
    }
    for j in 0..<42 {
        target.setStrokeColor(ink(0x48aed5,0.2))
        target.setLineWidth(2)
        let u=Double(j)*2
        target.move(to:CGPoint(x:425+u,y:255));target.addLine(to:CGPoint(x:470+u,y:230-u*0.68))
        target.strokePath()
    }
    for (x,y,r) in [(442.0,201.0,11.0),(419.0,186.0,7.0),(429.0,181.0,4.0)]{
        target.saveGState();target.translateBy(x:x,y:y);target.scaleBy(x:r,y:r)
        wave([-1,1,-0.6,0.23,0.1,0.2,0.2,-0.5,0.52,-0.41,0.48,0,1,0.08,0.1,0.25,0.2,0.4,-1,1],blue)
        target.restoreGState()
    }
    wave([313,39,352,43,345,53,369,45,397,78,410,39,441,35,385,35,353,37,313,39],0xdedbd5)
    if i == 0 {
        wave([34,116,50,117,56,130,63,150,78,112,124,108,155,107,111,93,67,97,34,116],blue)
        wave([72,131,181,98,176,151,264,125,343,99,382,167,481,115,443,120,449,95,404,73,293,108,261,143,195,118,116,92,89,125,72,131],red)
        text("志存高远",153,182,26,red);text("方能登高望远",258,183,21,blue)
        text("胸怀天下才可",193,150,21,blue);text("大展宏图",321,149,26,red)
        target.setStrokeColor(ink(0x786e72));target.setLineWidth(7);target.setLineCap(.round)
        for line in [[105,184,91,161,102,141,68,129],[92,161,117,168,137,156],[98,177,84,184,74,174],[103,181,123,193,128,182]]{
            for j in stride(from:0,to:line.count,by:2){
                let a=CGPoint(x:line[j],y:line[j+1])
                if j==0{target.move(to:a)}else{target.addLine(to:a)}
            }
            target.strokePath()
        }
        target.setFillColor(ink(0x786e72));target.fillEllipse(in:CGRect(x:103,y:184,width:15,height:15))
    }else{
        wave([40,112,107,159,139,78,216,111,286,135,403,121,447,64,365,111,257,82,215,96,154,113,103,135,40,112],blue)
        wave([55,131,125,160,191,77,272,122,369,163,443,121,479,109,383,123,346,131,287,111,168,64,142,158,55,131],red)
        wave([51,135,98,214,154,201,193,170,135,191,98,189,51,135],0xc8d2da)
    }
    target.restoreGState()
}
// The blue sign and the adjacent double door occupy separate planes at 7½.
patch(11.8,760,[0,768,384,182],[9,0,673,7,664,383,7,349],source(2183))
target.setFillColor(ink(0x123660));target.fill(CGRect(x:0,y:98,width:384,height:82))
text("江西省软件工程创新实验教学示范中心",12,140,20,0xf4efda)
text("JIANGXI PROVINCIAL EXPERIMENTAL TEACHING CENTER FOR SOFTWARE ENGINEERING INNOVATION",13,118,7,0xf4efda)
patch(8.7,760,[0,950,384,37],[2,250,469,234,467,273,2,291],source(2175))
patch(8.7,760,[0,987,384,37],[5,118,397,123,397,155,5,156],source(2175))
patch(18.2,680,[384,768,192,168],[85,12,403,12,402,342,75,354],source(2182))
patch(149.2,760,[384,936,192,88],[404,68,502,68,497,117,403,113],source(2174))
patch(9.6,760,[576,768,192,100],[391,202,544,209,594,306,412,305],source(2175))
patch(145.2,760,[576,868,192,80],[121,279,544,284,563,300,95,295],source(2174))
patch(8.7,760,[576,948,192,76],[655,0,759,66,747,96,613,8],source(2175))
patch(24.8,700,[768,768,128,90],[137,157,324,154,325,265,144,280],source(2183))
patch(323.5,760,[768,858,128,166],[601,2,675,1,666,177,602,166],source(2174))
patch(13.6,700,[896,768,128,256],[120,3,411,2,390,386,141,386],source(2183))
writeAtlas(target.makeImage()!,CommandLine.arguments[1],quality:0.75)
