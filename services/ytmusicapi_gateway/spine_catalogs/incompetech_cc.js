/* Reviewed, single-recording CC BY catalog for live playback acceptance.
 * No remote module install, third-party credentials, or music bytes in Breezze.
 * Source: https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400011
 * Duration evidence: https://commons.wikimedia.org/wiki/File:Kevin_MacLeod_~_Monkeys_Spinning_Monkeys.ogg
 */
const track = Object.freeze({id:"USUAN1400011",title:"Monkeys Spinning Monkeys",artist:"Kevin MacLeod",duration:125,format:"mp3"});
module.exports = {
  searchTracks(query,limit) {
    const words=String(query).toLowerCase().trim().split(/\s+/);
    const text=(track.title+" "+track.artist+" "+track.id).toLowerCase();
    return {tracks:limit>0&&words.every(word=>word&&text.includes(word))?[track]:[]};
  },
  getTrackStreamUrl(id) {
    if(id!==track.id)return {error:"Unknown recording"};
    return {streamUrl:"https://incompetech.com/music/royalty-free/mp3-royaltyfree/Monkeys%20Spinning%20Monkeys.mp3",
      streamType:"progressive",track:{id:track.id,format:"mp3",mimeType:"audio/mpeg"}};
  }
};
