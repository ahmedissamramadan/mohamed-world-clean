(function(){
  var chips=document.getElementById('chips');
  if(!chips) return;
  var days=[].slice.call(document.querySelectorAll('.day[data-day]'));
  chips.addEventListener('click',function(e){
    var b=e.target.closest('.chip'); if(!b) return;
    var comp=b.getAttribute('data-comp');
    [].slice.call(chips.children).forEach(function(c){c.setAttribute('aria-pressed', String(c===b));});
    days.forEach(function(sec){
      var shown=0;
      [].slice.call(sec.querySelectorAll('.m')).forEach(function(row){
        var ok = comp==='all' || (row.getAttribute('data-comp')||'')===comp;
        row.style.display = ok?'':'none';
        if(ok) shown++;
      });
      sec.style.display = shown? '':'none';
    });
  });
})();