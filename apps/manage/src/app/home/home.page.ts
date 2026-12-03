import { Component } from '@angular/core';
import { IonButtons, IonContent, IonHeader, IonMenuButton, IonTitle, IonToolbar } from '@ionic/angular';

// Scaffold placeholder. Real organiser screens arrive as OpenSpec changes.
@Component({
  selector: 'sym-home-page',
  imports: [IonHeader, IonToolbar, IonButtons, IonMenuButton, IonTitle, IonContent],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-menu-button></ion-menu-button></ion-buttons>
        <ion-title>Symposi manage</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">Manage app scaffold</ion-content>
  `,
})
export class HomePage {}
