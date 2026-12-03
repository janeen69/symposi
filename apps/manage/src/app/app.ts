import { Component } from '@angular/core';
import {
  IonApp, IonContent, IonHeader, IonItem, IonList, IonMenu, IonRouterOutlet, IonSplitPane, IonTitle, IonToolbar,
} from '@ionic/angular';

@Component({
  imports: [IonApp, IonSplitPane, IonMenu, IonHeader, IonToolbar, IonTitle, IonContent, IonList, IonItem, IonRouterOutlet],
  selector: 'sym-root',
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {}
