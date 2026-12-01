/* 深度学习第三篇 · 数据流背景
   神经节点分层 + 前后向流动粒子：
   青色粒子 = 前向传播（输入 → 输出），粉色粒子 = 误差回传（输出 → 输入）。
   呼应正文：数据怎么从输入走到输出，预测错了又怎么把误差传回去。 */
(function(){
    var canvas=document.getElementById('tf-canvas');
    if(!canvas)return;
    var ctx=canvas.getContext('2d');
    var W=0,H=0;

    function resize(){
        W=canvas.width=window.innerWidth;
        H=canvas.height=window.innerHeight;
        buildNet();
    }
    window.addEventListener('resize',resize);
    resize();

    /* 简化示意图网络：5 层，尺寸节奏模仿正文 layer=[41,4,2,3,2] */
    var layerSizes=[9,4,2,3,2];
    var cols=layerSizes.length;
    var nodes=[],links=[],byC=[];

    function buildNet(){
        nodes=[];
        byC=[];
        for(var c=0;c<cols;c++)byC.push([]);
        var top=H*0.27,bot=H*0.72;
        var x0=Math.max(W*0.1,60),x1=W*0.9;
        for(var ci=0;ci<cols;ci++){
            var n=layerSizes[ci];
            var cx=x0+(x1-x0)*(cols===1?0.5:ci/(cols-1));
            for(var i=0;i<n;i++){
                var cy=top+(bot-top)*(n===1?0.5:i/(n-1));
                var node={c:ci,i:i,x:cx,y:cy,r:2.2+(n===1?2:0.8)};
                nodes.push(node);
                byC[ci].push(node);
            }
        }
        /* 相邻层全连接 */
        links=[];
        for(var a=0;a<nodes.length;a++){
            for(var b=0;b<nodes.length;b++){
                if(nodes[b].c===nodes[a].c+1){
                    links.push({x1:nodes[a].x,y1:nodes[a].y,x2:nodes[b].x,y2:nodes[b].y});
                }
            }
        }
    }

    /* 轨道：前向路径（层0→末层），反向路径取同样的层但反着走 */
    var TRACKS=9, pathF=[],pathB=[];
    function buildPaths(){
        pathF=[];pathB=[];
        for(var k=0;k<TRACKS;k++){
            var seq=[];
            var idx=k;
            for(var c=0;c<cols;c++){
                var layer=byC[c];
                seq.push(layer[idx%layer.length]);
                idx=Math.floor(idx/2.2)+1;
            }
            pathF.push(seq);
            pathB.push(seq.slice().reverse());
        }
    }
    buildPaths();

    /* 静止暗紫字符薄雾 */
    var rain=[];
    function buildRain(){
        rain=[];
        for(var i=0;i<38;i++){
            rain.push({x:Math.random()*W,y:Math.random()*H,ch:'{}[]=+>.<´'.charAt((Math.random()*10)|0),a:0.03+Math.random()*0.06,s:0.12+Math.random()*0.3});
        }
    }
    buildRain();

    /* 粒子 */
    function spawn(done,dir){
        var path=dir<0?pathB:pathF;
        var k=(Math.random()*TRACKS)|0;
        var seg=path[k].length-1;
        done.push({seg:0,t:0,path:k,dir:dir,sp:0.004+Math.random()*0.007});
    }
    var parts=[];
    for(var i=0;i<26;i++)spawn(parts,1);
    for(var i=0;i<16;i++)spawn(parts,-1);

    var frame=0;
    function tick(){
        requestAnimationFrame(tick);
        if(document.hidden)return;
        frame++;
        ctx.clearRect(0,0,W,H);

        /* 字符薄雾 */
        ctx.font='12px "Cascadia Code",Consolas,monospace';
        for(var i=0;i<rain.length;i++){
            var r=rain[i];
            r.y+=r.s;
            if(r.y>H+20){r.y=-20;r.x=Math.random()*W;}
            ctx.fillStyle='rgba(140,110,255,'+r.a+')';
            ctx.globalAlpha=r.a;
            ctx.fillText(r.ch,r.x,r.y);
        }
        ctx.globalAlpha=1;

        /* 连接弧 */
        ctx.lineWidth=1;
        for(var i=0;i<links.length;i++){
            var l=links[i];
            ctx.strokeStyle='rgba(90,80,180,0.22)';
            ctx.beginPath();
            ctx.moveTo(l.x1,l.y1);
            ctx.lineTo(l.x2,l.y2);
            ctx.stroke();
        }

        /* 神经元节点（微光） */
        for(var i=0;i<nodes.length;i++){
            var n=nodes[i];
            ctx.beginPath();
            ctx.arc(n.x,n.y,n.r,0,Math.PI*2);
            ctx.fillStyle='rgba(150,190,255,0.35)';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(n.x,n.y,n.r*0.45,0,Math.PI*2);
            ctx.fillStyle='rgba(220,240,255,0.8)';
            ctx.fill();
        }

        /* 流动粒子 */
        for(var i=0;i<parts.length;i++){
            var p=parts[i];
            var path=p.dir<0?pathB[p.path]:pathF[p.path];
            p.t+=p.sp;
            if(p.t>=1){
                p.t=0;p.seg++;
                if(p.seg>=path.length-1){
                    if(p.dir>0){
                        /* 到达输出层 → 变粉色误差往回传（反向） */
                        p.dir=-1;p.seg=0;p.path=(Math.random()*TRACKS)|0;
                    }else{
                        spawn(parts,1);
                        parts.splice(i,1);i--;
                        continue;
                    }
                }
            }
            var a=path[p.seg],b=path[p.seg+1];
            if(!b){parts.splice(i,1);i--;continue;}
            var x=a.x+(b.x-a.x)*p.t;
            var y=a.y+(b.y-a.y)*p.t;
            ctx.beginPath();
            ctx.arc(x,y,1.8,0,Math.PI*2);
            ctx.fillStyle=p.dir>0?'rgba(0,229,255,'+(0.5+0.4*Math.sin(frame*0.1+p.seg))+')':'rgba(255,122,184,'+(0.5+0.4*Math.sin(frame*0.1+p.seg))+')';
            ctx.fill();
        }
    }
    tick();
})();