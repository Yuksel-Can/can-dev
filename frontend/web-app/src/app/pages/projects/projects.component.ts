import { Component } from '@angular/core';

@Component({
  selector: 'app-projects',
  standalone: true,
  imports: [],
  templateUrl: './projects.component.html',
  styleUrl: './projects.component.css'
})
export class ProjectsComponent {

  projects: Array<any> = [
    {
      name: "Portfolio",
      description: "Bu proje aciklamasidir.",
      image: "assets/img/ninja.png",
      github: "https://github.com/Yuksel-Can",
      view: "https://github.com/Yuksel-Can",
      status: true,
      date: "April - 2026",
      demo: false,
      personal: true,
      tech: [
        {
          name: "Angular",
          image: "assets/img/angular17.svg",
        },
        {
          name: "Tailwind",
          image: "assets/img/tailwindcss.svg",
        }
      ]
    }
  ]
}
