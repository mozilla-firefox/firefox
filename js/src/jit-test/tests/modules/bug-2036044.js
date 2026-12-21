var C = registerModule('C', parseModule('export var x = 1;'));
var B = registerModule('B', parseModule('import { ns } from "A";'));
var A = registerModule('A', parseModule('import "B"; export * as ns from "C";'));
moduleLoadAndLink(A);

registerModule('m0', parseModule(`export * from 'm1';\nexport * as y from 'm2';`));
registerModule('m1', parseModule(`export { y } from 'm0';`));
registerModule('m2', parseModule(``));
import('m0');
drainJobQueue();
