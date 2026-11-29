import { Component } from '@angular/core';
import { RankingPage } from './ranking/ranking-page';

@Component({
  selector: 'app-root',
  imports: [RankingPage],
  template: '<app-ranking-page />',
})
export class App {}
