// Spotify lyrics for Nextin. Process only timed text already returned to the app.
// No runtime name detection, third-party JS, account lookup or playback requests.
(function () {
  "use strict";
  var key = "spotify.inline.status.1";
  var finished = false;
  function done(result) {
    if (finished) return;
    finished = true;
    $done(result || {});
  }
  function record(code) {
    if (finished) return;
    try { $persistentStore.write(new Date().toISOString() + " " + code, key); } catch (_) {}
  }
  function stop(code) {
    record(code);
    done();
  }
  function utf8(text) {
    var encoded = encodeURIComponent(text), out = [];
    for (var i = 0; i < encoded.length; i++) {
      if (encoded[i] === "%") {
        out.push(parseInt(encoded.slice(i+1,i+3),16));
        i += 2;
      } else out.push(encoded.charCodeAt(i));
    }
    return out;
  }
  function decode(bytes) {
    var encoded = "";
    for (var i=0; i<bytes.length; i++) encoded += "%" + ("0"+bytes[i].toString(16)).slice(-2);
    return decodeURIComponent(encoded);
  }
  // Walk original fields in place order. Re-encode only edited length-delimited
  // fields. Keep time values, existing translations and unknown metadata intact.
  function size(value) {
    return value < 128 ? [value] : [(value % 128) + 128].concat(size(Math.floor(value/128)));
  }
  function fields(buffer, number, transform) {
    var pos = 0, chunks = [], count = 0;
    function read() {
      var value=0, factor=1;
      for (var i=0; i<10 && pos<buffer.length; i++) {
        var b=buffer[pos++];
        value += (b & 127)*factor;
        if (b < 128) return value;
        factor *= 128;
      }
      throw Error("invalid varint");
    }
    while (pos < buffer.length) {
      if (++count > 12000) throw Error("field count");
      var start=pos, tag=read(), wire=tag%8, tagEnd=pos;
      if (tag<8 || tag>4294967295) throw Error("invalid field");
      if (wire===2) {
        var length=read(), end=pos+length;
        if (end>buffer.length) throw Error("truncated");
        if (Math.floor(tag/8)===number) {
          var data=transform(buffer.slice(pos,end));
          chunks.push(buffer.slice(start,tagEnd),size(data.length),data);
          pos=end;
          continue;
        }
        pos=end;
      } else if (wire===0) read();
      else if (wire===1) pos+=8;
      else if (wire===5) pos+=4;
      else throw Error("wire type");
      if (pos>buffer.length) throw Error("truncated");
      chunks.push(buffer.slice(start,pos));
    }
    var result=[];
    chunks.forEach(function(chunk){
      for (var j=0; j<chunk.length; j++) result.push(chunk[j]);
    });
    return result;
  }
  function protobuf(bytes, edit) {
    return fields(bytes,1,function (lyrics) {
      return fields(lyrics,2,function (line) {
        return fields(line,2,function (words) {
          if (words.length>8192) throw Error("line size");
          return utf8(edit(decode(words)));
        });
      });
    });
  }
  function convert(input,edit) {
    var text=typeof input==="string", bytes;
    if (!text) {
      if (Object.prototype.toString.call(input)==="[object Uint8Array]" || Array.isArray(input)) bytes=Array.from(input);
      else if (Object.prototype.toString.call(input)==="[object ArrayBuffer]") bytes=Array.from(new Uint8Array(input));
      else throw Error("body type");
    }
    var result;
    if (text || bytes[0]===123) {
      var obj=JSON.parse(text?input:decode(bytes));
      if (!obj.lyrics || !Array.isArray(obj.lyrics.lines)) throw Error("not lyrics");
      obj.lyrics.lines.forEach(function(line){
        if (typeof line.words==="string") line.words=edit(line.words);
      });
      var json=JSON.stringify(obj);
      if (text) return json;
      result=utf8(json);
    } else result=protobuf(bytes,edit);
    if (Array.isArray(input)) return result;
    var out=new Uint8Array(result);
    return Object.prototype.toString.call(input)==="[object Uint8Array]" ? out : out.buffer;
  }
  function translate(lines,cb) {
    if (typeof $httpClient==="undefined" || typeof $httpClient.get!=="function") return cb("NO_HTTP");
    var url="https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=auto&tl=zh-CN&q="+encodeURIComponent(lines.join("\r"));
    // Do not copy any headers, request URL or authentication from Spotify.
    try {
      $httpClient.get({url:url,timeout:7},function(err,res,data) {
        if (finished) return;
        var status=Number(res && (res.statusCode||res.status));
        if (err || !res) return cb("NETWORK");
        if (status && status!==200) return cb("HTTP_"+status);
        var rows;
        try {
          var reply=JSON.parse(data);
          rows=reply[0].map(function(row){return row[0]||"";}).join("").split(/\r\n|\r|\n/);
          if (rows.length!==lines.length) return cb("LINE_COUNT");
        } catch (_) { return cb("RESPONSE"); }
        cb(null,rows);
      });
    } catch (_) { cb("HTTP_API"); }
  }
  function check() {
    var last="NO_EVENT";
    try {
      var saved=$persistentStore.read(key);
      if (saved && /^[0-9TZ:.-]+ [A-Z0-9_]+$/.test(saved)) last=saved;
    } catch (_) { last="NO_STORAGE"; }
    translate(["Open file"],function(err,rows){
      var status=err || (/[\u3400-\u9fff]/.test(rows[0])?"OK":"NO_ZH");
      var page="Nextin lyrics 1\n脚本执行：OK\n翻译服务："+status+"\n最近歌词请求（UTC）："+last;
      done({response:{status:200,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"},body:page}});
    });
  }
  if (typeof $request==="undefined" || !$request || ($request.method && $request.method!=="GET")) return done();
  var url=$request.url;
  if (/^https:\/\/guc3-spclient\.spotify\.com(:443)?\/nextin-lyrics-status$/.test(url)) return check();
  if (!/^https:\/\/(spclient\.wg|[a-z0-9-]+-spclient)\.spotify\.com(:443)?\/color-lyrics\/v[0-9]+\/track\/[a-zA-Z0-9]+([/?]|$)/.test(url)) return done();
  record("HIT");
  if (typeof setTimeout==="function") setTimeout(function(){ if (!finished) stop("TIMEOUT"); },16000);
  try {
    var sc=Number($response.statusCode||$response.status);
    if (sc && sc!==200) return stop("SOURCE_"+sc);
    var body=$response.body;
    if (!body || (body.byteLength||body.length)>524288) return stop("BODY");
    var originals=[], unique=new Map(), groups=[], batch=[], cost=0;
    convert(body,function(word) {
      var clean=word.trim().replace(/[\r\n]+/g," ");
      originals.push(clean);
      if (!clean || /^[\s♪♫♬]+$/.test(clean) || unique.has(clean)) return word;
      var n=encodeURIComponent(clean).length+3;
      if (n>4600) return word;
      if (cost+n>4600 || batch.length>=70) { groups.push(batch); batch=[]; cost=0; }
      unique.set(clean,"");
      batch.push(clean);
      cost+=n;
      return word;
    });
    if (batch.length) groups.push(batch);
    if (!groups.length || groups.length>12) return stop("NO_LINES_OR_TOO_LARGE");
    var remaining=groups.length, next=0, failure="", translated=0;
    function render(){
      try {
        var idx=0, result=convert(body,function(word){
          var clean=originals[idx++], zh=(unique.get(clean)||"").trim();
          if (!zh || zh===clean || !/[\u3400-\u9fff]/.test(zh)) return word;
          translated++;
          return word+"\n"+zh;
        });
        if (!translated) return stop(failure||"NO_ZH");
        record(failure?"PARTIAL":"BILINGUAL");
        done({body:result});
      } catch (_) { stop("ENCODE"); }
    }
    function send(){
      if (next>=groups.length || finished) return;
      var lines=groups[next++];
      translate(lines,function(err,rows){
        if (err) failure=err;
        else lines.forEach(function(line,i){unique.set(line,rows[i]);});
        if (--remaining===0) render();
        else send();
      });
    }
    record("TRANSLATING");
    send(); send();
  } catch (_) { stop("DECODE"); }
})();
