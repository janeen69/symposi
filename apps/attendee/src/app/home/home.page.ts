import { Component } from '@angular/core';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';

// Scaffold placeholder. Real attendee screens arrive as OpenSpec changes.
@Component({
  selector: 'sym-home-page',
  imports: [IonHeader, IonToolbar, IonTitle, IonContent],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Symposi</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">Attendee app scaffold</ion-content>
  `,
})
export class HomePage {}
