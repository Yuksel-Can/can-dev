import { ProjectsComponent } from './pages/projects/projects.component';
import { Routes } from '@angular/router';
import { TechToolsComponent } from './pages/tech-tools/tech-tools.component';
import { BlogsComponent } from './pages/blogs/blogs.component';
import { ReviewFormComponent } from './others/review-form/review-form.component';
import { HomeComponent } from './pages/home/home.component';
import { AboutComponent } from './pages/about/about.component';

export const routes: Routes = [
    {
        path: '',
        redirectTo: '/home',
        pathMatch: 'full'
    },
    {
        path: 'home',
        component: HomeComponent
    },
    {
        path: 'share-review',
        component: ReviewFormComponent
    },
    {
        path: 'about',
        component: AboutComponent
    },
    {
        path: 'tools',
        component: TechToolsComponent
    },
    {
        path: 'projects',
        component: ProjectsComponent
    },
    {
        path: 'blogs',
        component: BlogsComponent
    }
];
