const Training = (() => {
  const duration = 60;
  const bpm = 120;
  const beatSeconds = 60 / bpm;
  const stages = [
    { name: '双臀夹紧', start: 0, end: 14, color: '#74e1cf', pattern: ['双', '松', '双', '松'] },
    { name: '左右交替', start: 14, end: 38, color: '#33d7f4', pattern: ['左', '右', '左', '右'] },
    { name: '变奏', start: 38, end: 60, color: '#c9ec72', pattern: ['双', '左', '右', '双', '右', '左', '双', '左', '右', '双', '松'] },
  ];
  const actions = {
    '双': { label: '双臀夹紧', left: true, right: true, color: '#74e1cf' },
    '左': { label: '夹紧左臀', left: true, right: false, color: '#33d7f4' },
    '右': { label: '夹紧右臀', left: false, right: true, color: '#c9ec72' },
    '松': { label: '放松臀部', left: false, right: false, color: '#a0b2bd' },
    '准备': { label: '准备开始', left: false, right: false, color: '#74e1cf' },
  };
  const beats = [];
  let count = 0;

  for (let index = 0; index < duration / beatSeconds; index++) {
    const time = index * beatSeconds;
    const stageIndex = stages.findIndex(stage => time < stage.end);
    const stage = stages[stageIndex];
    const stageBeat = (time - stage.start) / beatSeconds;
    const patternIndex = stageIndex === 0 && stageBeat < 4 ? -1 : (stageBeat - (stageIndex === 0 ? 4 : 0)) % stage.pattern.length;
    const symbol = patternIndex < 0 ? '准备' : stage.pattern[patternIndex];
    const action = actions[symbol];
    if (action.left || action.right) count++;
    beats.push({ time, stageIndex, patternIndex, symbol, action, count });
  }

  function getBeat(time) {
    return beats[Math.min(beats.length - 1, Math.max(0, Math.floor(time / beatSeconds)))];
  }

  return { duration, bpm, beatSeconds, stages, beats, getBeat, count };
})();

if (typeof module !== 'undefined') module.exports = Training;
