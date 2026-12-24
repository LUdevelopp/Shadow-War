/* filtre anti-insultes : mots français et anglais, chiffres et accents ramenés aux lettres */
const N = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[@4]/g,"a").replace(/3/g,"e").replace(/[1!|]/g,"i").replace(/0/g,"o").replace(/[5$]/g,"s").replace(/7/g,"t").replace(/[^a-z]/g,"").replace(/(.)\1+/g,"$1");
/* le mot entier */
const MOT = new Set("con cons cone cones pd pds pede pedes fdp ntm tg ftg pute putes puta putain bite bites bit chate chates cul culs nique niques niquer niker nik negre negres nigre bicot bicots bougnoul bougnoule youpin youpins raton gouine gouines tapete tapetes tarlouze tafiole salope salopes salop salops batard batards batar encule encules enculer enfoire enfoires merde merdes conard conards conase conases couile couiles branleur branleurs abruti abrutis debile debiles mongol mongols trizo triso gogol poufiase connar conar suce suces suceur suceuse violeur viol bouge fuck fucker fucking shit bitch bitches cunt nigga niga niger nigers fagot fag whore slut dick ase ashole retard hitler nazi nazis".split(" "));
/* n'importe où dans le mot */
const DANS = /encul|niqueta|niktam|filsdepu|fildepu|salopar|conard|conase|batard|enfoir|motherfuck|bougnoul|youpin|negro|pedophil|pedofil|tamere|putedeta/;
const mal = w => { const n = N(w); return n.length > 1 && (MOT.has(n) || DANS.test(n)); };
MOT.delete("bouge"); MOT.delete("bit"); MOT.delete("ase"); MOT.delete("niger"); MOT.delete("raton"); MOT.delete("cone"); MOT.delete("cones"); MOT.delete("mongol"); MOT.delete("mongols");
const TA = /\b(ta|sa|vos|ton)\s+(gueule|mere\s+la)/i;
/* lettres séparées : « c o n n a r d » */
const colle = s => s.replace(/(^|[^\p{L}\p{N}])((?:[\p{L}\p{N}@$!][\s._*-]+){2,}[\p{L}\p{N}@$!])(?![\p{L}\p{N}])/gu,(a,b,c) => mal(c) ? b+"***" : a);
export const masque = s => colle(s).replace(/[\p{L}\p{N}@$!'’]+/gu,w => mal(w) || w.split(/['’]/).some(mal) ? "***" : w).replace(TA,"***").replace(/\bfils\s+de\s+\*+/gi,"***");
export const insulte = s => masque(s) !== s || mal(s) || DANS.test(N(s));
