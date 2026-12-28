import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { trigger, transition, style, animate, query, stagger } from '@angular/animations';
import { Project2Component } from './home-cards/project-2/project-2.component';
import { Project1Component } from './home-cards/project-1/project-1.component';
import { HowItStartedComponent } from './home-cards/how-it-started/how-it-started.component';
import { TechsComponent } from './home-cards/techs/techs.component';
import { MapsComponent } from './home-cards/maps/maps.component';
import { SocialComponent } from './home-cards/social/social.component';
import { ContactMeComponent } from './home-cards/contact-me/contact-me.component';
import { DarkmodeComponent } from './home-cards/darkmode/darkmode.component';
import { HomeRoadmapComponent } from './home-cards/home-roadmap/home-roadmap.component';
import { ProfileComponent } from './home-cards/profile/profile.component';
import { GithubComponent } from './home-cards/github/github.component';
import { SnowPromptBar } from '../../snow-prompt-bar/snow-prompt-bar';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, ProfileComponent, MapsComponent, TechsComponent, DarkmodeComponent, SocialComponent, ContactMeComponent, HowItStartedComponent, GithubComponent, /*Project1Component, Project2Component,*/ HomeRoadmapComponent, SnowPromptBar],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
  animations: [
    trigger('listAnimation', [
      transition('* => *', [
        query(':enter', [
          style({ opacity: 0, transform: 'translateY(20px)' }),
          stagger(100, [
            animate('0.5s ease-out', style({ opacity: 1, transform: 'translateY(0)' }))
          ])
        ], { optional: true })
      ])
    ])
  ]
})
export class HomeComponent {
  // No complex logic needed! CSS handles the responsiveness now.
  readonly selectedDate = signal<Date>(new Date());

  selectedDate2 = new Date();

  isLoggedIn(): boolean {
    const month = this.selectedDate2.getMonth() + 1; // 1 = Ocak, 11 = Kasım, 12 = Aralık
    const day = this.selectedDate2.getDate();

    const dateCode = month * 100 + day; // 15 Kasım -> 1115, 15 Mart -> 315

    // Yıl geçişi içerdiği için (1115..1231) VEYA (101..315)
    return dateCode >= 1115 || dateCode <= 315;
  }
}
