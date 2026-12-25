// Cartas iniciais: tudo que você já viu nas lições. Edite à vontade dentro do app.
window.SEED = {
  // [artigo, palavra, tradução (PT · EN), exemplo, baralho]
  nouns: [
    ["die","Freiheit","liberdade · freedom","Freiheit ist mir wichtig.","Artigos"],
    ["die","Zeitung","jornal · newspaper","Ich lese die Zeitung.","Artigos"],
    ["das","Mädchen","menina · girl","Das Mädchen spielt im Garten.","Artigos"],
    ["der","Optimismus","otimismo · optimism","Mit Optimismus geht alles leichter.","Artigos"],
    ["der","Lehrling","aprendiz · apprentice","Der Lehrling lernt viel.","Artigos"],
    ["das","Museum","museu · museum","Wir besuchen das Museum.","Artigos"],
    ["die","Bäckerei","padaria · bakery","Die Bäckerei öffnet um sechs Uhr.","Artigos"],
    ["der","Motor","motor · engine","Der Motor ist laut.","Carros"],
    ["die","Natur","natureza · nature","Ich liebe die Natur.","Artigos"],
    ["das","Thema","tema · topic","Das Thema ist interessant.","Artigos"],
    ["der","Honig","mel · honey","Ich esse Brot mit Honig.","Artigos"],
    ["der","König","rei · king","Der König wohnt im Schloss.","Artigos"],
    ["der","Käfig","gaiola · cage","Der Vogel sitzt im Käfig.","Artigos"],
    ["der","Frühling","primavera · spring","Im Frühling blühen die Blumen.","Artigos"],
    ["das","Brötchen","pãozinho · bread roll","Ich esse ein Brötchen.","Artigos"],
    ["das","Instrument","instrumento · instrument","Er spielt ein Instrument.","Artigos"],
    ["das","Zentrum","centro · center","Der Bahnhof liegt im Zentrum.","Artigos"],
    ["die","Freundschaft","amizade · friendship","Unsere Freundschaft ist stark.","Artigos"],
    ["die","Information","informação · information","Ich brauche mehr Informationen.","Artigos"],
    ["die","Universität","universidade · university","Sie studiert an der Universität.","Artigos"],
    ["die","Schönheit","beleza · beauty","Die Schönheit der Stadt ist toll.","Artigos"],
    ["die","Reise","viagem · trip","Die Reise dauert drei Stunden.","Viagens"],
    ["die","Technik","técnica, tecnologia · technology","Die Technik der Bahn ist modern.","Carros"],
    ["der","Zug","trem · train","Der Zug kommt um acht Uhr an.","Trens"],
    ["der","Bahnhof","estação · train station","Wir treffen uns am Bahnhof.","Trens"],
    ["das","Gleis","plataforma, trilho · platform, track","Der Zug fährt auf Gleis fünf ab.","Trens"],
    ["das","Flugzeug","avião · airplane","Das Flugzeug landet pünktlich.","Aviação"],
    ["der","Flughafen","aeroporto · airport","Der Flughafen ist groß.","Aviação"],
    ["das","Auto","carro · car","Mein Auto ist rot.","Carros"],
    ["der","Hunger","fome · hunger","Ich habe Hunger.","sein & haben"],
    ["der","Durst","sede · thirst","Wir haben Durst.","sein & haben"],
    ["die","Angst","medo · fear","Sie hat Angst.","sein & haben"],
    // Exceções que vale decorar
    ["die","Mutter","mãe · mother (exceção do -er)","Meine Mutter kocht gern.","Exceções"],
    ["das","Fenster","janela · window (exceção do -er)","Das Fenster ist offen.","Exceções"],
    ["der","Junge","menino · boy (exceção do -e)","Der Junge spielt Fußball.","Exceções"],
    ["der","Reichtum","riqueza · wealth (exceção do -tum)","Reichtum macht nicht glücklich.","Exceções"],
    ["die","Erlaubnis","permissão · permission (exceção do -nis)","Ich brauche eine Erlaubnis.","Exceções"]
  ],
  // [frase com {{lacuna}}, tradução]
  clozes: [
    ["Ich {{bin}} müde.","Eu estou cansado."],
    ["Du {{hast}} Hunger.","Você tem fome."],
    ["Er {{hat}} Angst.","Ele tem medo."],
    ["Wir {{sind}} müde.","Nós estamos cansados."],
    ["Ihr {{habt}} Durst.","Vocês têm sede."],
    ["Sie {{ist}} 30 Jahre alt.","Ela tem 30 anos."],
    ["Ich {{habe}} eine Zeitung.","Eu tenho um jornal."],
    ["Ich bin 30 Jahre {{alt}}.","Eu tenho 30 anos."],
    ["Wir {{haben}} Hunger.","Nós temos fome."],
    ["Der Zug {{ist}} pünktlich.","O trem está pontual."]
  ],
  // Os três "feitiços" dos finais dos substantivos
  basics: [
    ["DER: quais são os 5 finais?","-ig · -ling · -or · -ismus · -er","Artigos"],
    ["DAS: quais são os 7 finais?","-tum · -chen · -ma · -ment · -um · -lein · -nis","Artigos"],
    ["DIE: quais são os 11 finais?","-heit · -ung · -keit · -ei · -schaft · -ion · -ie · -tät · -ik · -ur · -e","Artigos"]
  ]
};
