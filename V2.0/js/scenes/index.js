// Every scene, by the name used with game.goTo().
import { TitleScene } from './title.js';
import { IntroScene } from './intro.js';
import { TutorialScene } from './tutorial.js';
import { CourtyardScene } from './courtyard.js';
import { BiodomeIntroScene } from './biodomeIntro.js';
import { BiodomeScene } from './biodome.js';
import { TerraVaultScene } from './terravault.js';
import { WorkbenchScene } from './workbench.js';
import { EndingScene } from './ending.js';

export const SCENES = {
    title: TitleScene,
    intro: IntroScene,
    tutorial: TutorialScene,
    courtyard: CourtyardScene,
    biodomeIntro: BiodomeIntroScene,
    biodome: BiodomeScene,
    terravault: TerraVaultScene,
    workbench: WorkbenchScene,
    ending: EndingScene,
};
