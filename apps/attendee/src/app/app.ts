import { Component } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';

@Component({
  imports: [IonApp, IonRouterOutlet],
  selector: 'sym-root',
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {}
