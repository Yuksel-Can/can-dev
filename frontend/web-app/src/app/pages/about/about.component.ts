import { Component, CUSTOM_ELEMENTS_SCHEMA, OnInit } from '@angular/core';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
// import function to register Swiper custom elements
import { register } from 'swiper/element/bundle';
import { SupabaseService } from '../../core/services/supabase.service';
import { WorkInfoComponent } from './work-info/work-info.component';
// register Swiper custom elements
register();

@Component({
  selector: 'app-about',
  standalone: true,
  imports: [MatDialogModule],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './about.component.html',
  styleUrl: './about.component.css'
})
export class AboutComponent implements OnInit {

  constructor(private dialog: MatDialog) { }

  ngOnInit(): void {
  }
 
  openPopup(company: any): void {
    const dialogWidth = window.innerWidth > 768 ? '800px' : '90%';

    this.dialog.open(WorkInfoComponent, {
      width: '80%',
      maxWidth: '1200px',
      data: company,
    });
  }

  // Array of data
  aboutme1: string = `Yazılım geliştirmeyi, yalnızca çalışan bir şey ortaya çıkarmak değil; neden çalıştığını anlayıp daha iyisini öğrenmeye devam etmek olarak görüyorum. Java ve Spring ekosisteminde çalışıyor, Angular ile arayüzler geliştiriyorum. Benim için önemli olan temiz sürdürülebilir yazılım geliştirmek.`;
  
  aboutme2: string =`Öğrendiklerimi not alıp paylaşmayı seviyorum. Can Dev’i de bu amaçla kuruyorum: öğrendiklerimi, çözdüğüm sorunları ve üzerinde çalıştığım projeleri bir araya getiren kişisel bir alan. Yolda öğrendiklerimi paylaşarak hem kendime hem de benzer yoldan geçenlere faydalı olmasını umuyorum.`;

  work: Array<any> = [
    {
      id: 1,
      company: 'Türktrust Bilgi Teknolojileri A.Ş.',
      position: 'Software Engineer',
      time_period: 'May 2025 - Present',
      place: 'Ankara,Türkiye',
      overview:
        'iTrend Solution is a forward-thinking technology company streamlining e-commerce operations through advanced automation and data-driven solutions.',
      my_role:
        'I spearhead the development of an API-driven platform that integrates Amazon Ads, SP-API, and warehouse APIs to enable real-time inventory synchronization and pricing automation. Leveraging Supervisor-based queues and caching mechanisms, I optimize workflows to accelerate report generation and sales data processing. My role also involves designing AI-powered dashboards utilizing OpenAI and local LLMs (Ollama) to provide actionable sales insights and demand forecasting. Additionally, I manage the AWS EC2 infrastructure to ensure high availability and scalability of our services.',
      impact:
        'My contributions have significantly enhanced system performance and operational efficiency. By automating complex inventory and pricing tasks, I reduced manual workload and improved data accuracy. The implementation of AI-driven analytics has empowered stakeholders with predictive insights for better decision-making. Furthermore, my targeted optimizations in infrastructure management have ensured a robust, high-performance environment capable of handling large-scale data processing demands.',
      projects: [
        {
          name: 'E Commerce',
          link: '#',
          image: 'assets/img/itrend-sp.webp',
          gallery: [
            // { image: 'assets/img/xxx/xxx.webp', name: 'LoginPages' },
          ],
        },
      ],
      tech: [
        {
          name: 'Mysql',
          link: 'https://www.mysql.com/',
          image: 'assets/img/mysql.svg',
        },
        {
          name: 'HTML5',
          link: 'https://developer.mozilla.org/en-US/docs/Web/HTML',
          image: 'assets/img/html5.svg',
        },
        {
          name: 'CSS3',
          link: 'https://developer.mozilla.org/en-US/docs/Web/CSS',
          image: 'assets/img/css3.svg',
        },
        {
          name: 'JavaScript',
          link: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript',
          image: 'assets/img/js.svg',
        },
        {
          name: 'jQuery',
          link: 'https://jquery.com/',
          image: 'assets/img/jquery.svg',
        },
        {
          name: 'Visual Studio Code',
          link: 'https://code.visualstudio.com/',
          image: 'assets/img/vscode.svg',
        },
        {
          name: 'Github',
          link: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript',
          image: 'assets/img/github.svg',
        },
        {
          name: "AWS",
          link: 'https://aws.amazon.com/',
          image: 'assets/img/aws.svg'
        },
        {
          name: "Ubuntu",
          link: 'https://www.kernel.org/',
          image: 'assets/img/ubuntu.svg'
        },
        {
          name: "Redis",
          link: "https://redis.io",
          image: "assets/img/redis.svg"
        },
      ],
    },
    {
      id: 2,
      company: 'Türktrust Bilgi Teknolojileri A.Ş.',
      position: 'Software Engineer',
      time_period: 'Mar 2023 - Apr 2025',
      place: 'Ankara,Türkiye',
      overview:
        'Türktrust is a premier provider of enterprise-grade software solutions, specializing in scalable applications and digital transformation.',
      my_role:
        'I focused on developing robust HRMS and ERP applications using Laravel and MySQL, tailoring solutions for high performance and security. I architected and maintained enterprise modules featuring SSO and multi-monolithic structures to enhance system reliability. My responsibilities included delivering RESTful APIs and collaborating closely with design and frontend teams to ensure seamless integration and a consistent, intuitive user experience across multiple business applications.',
      impact:
        'I played a pivotal role in standardizing scalable architecture and improving system security through advanced authentication protocols. My work on optimizing API integrations and modularizing core components led to greater system stability and easier maintenance. These efforts directly contributed to delivering reliable, high-quality enterprise solutions that streamlined client operations and elevated user satisfaction.',
      projects: [
        {
          name: 'Project1',
          link: '#',
          image: 'assets/img/png/turktrust.png',
          gallery: [
            // { image: 'assets/img/xxx/xxx.webp', name: 'LoginPages' },
          ],
        },
        {
          name: 'Project2',
          link: '#',
          image: 'assets/img/png/turktrust.png',
          gallery: [{ image: 'assets/img/swiftrevel.webp', name: 'Dashboard' }],
        },
        {
          name: 'Project3',
          link: '#',
          image: 'assets/img/png/turktrust.png',
          gallery: [
            { image: 'assets/img/rugr.webp', name: 'Dashboard' },
            { image: 'assets/img/rugr-dash.webp', name: 'Dashboard' },
          ],
        },
      ],
      tech: [
        {
          name: 'Mysql',
          link: 'https://www.mysql.com/',
          image: 'assets/img/mysql.svg',
        },
        {
          name: 'tailwind',
          link: 'https://tailwindcss.com/',
          image: 'assets/img/tailwindcss.svg',
        },
        {
          name: 'JavaScript',
          link: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript',
          image: 'assets/img/js.svg',
        },
        {
          name: 'Spatie-Permission',
          link: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript',
          image: 'assets/img/spatie.svg',
        },
        {
          name: 'Bitbucket',
          link: 'https://bitbucket.org/',
          image: 'assets/img/bitbucket.svg',
        },
        {
          name: 'Jira',
          link: 'https://www.atlassian.com/software/jira',
          image: 'assets/img/jira.svg',
        },
        // {
        //   name: 'Linux',
        //   link: 'https://www.kernel.org/',
        //   image: 'assets/img/linux.svg',
        // },
      ],
    },
    {
      id: 3,
      company: 'Türktrust Bilgi Teknolojileri A.Ş.',
      position: 'Jr. Software Developer',
      time_period: 'Sep 2022 - Mar 2023',
      place: 'Ankara, Türkiye',
      overview:
        'Türktrust Bilgi Teknolojileri A.Ş. specializes in engineering-grade software solutions for the oil, gas, and metal industries, emphasizing reliability and compliance.',
      my_role:
        'I developed and maintained critical reporting tools and Fixed Equipment Reliability software using Laravel and MySQL. My work focused on improving data accuracy and ensuring compliance with industry standards. I also actively managed bug tracking and resolution across multiple projects, ensuring stable and reliable application performance.',
      impact:
        'My improvements to the reporting tools directly enhanced data visibility and decision-making capabilities for the client. By consistently resolving bugs and optimizing code, I ensured high application uptime and reliability. This experience solidified my foundation in building industry-compliant software and maintaining rigorous quality standards in a fast-paced environment.',
      projects: [
        {
          name: 'Farmers Copper',
          link: '#',
          image: 'assets/img/png/turktrust.png',
          gallery: [
            { image: 'assets/img/png/turktrust.png', name: 'Dashboard' },
          ],
        },
      ],
      tech: [
        {
          name: 'Mysql',
          link: 'https://www.mysql.com/',
          image: 'assets/img/mysql.svg',
        },
        {
          name: 'HTML5',
          link: 'https://developer.mozilla.org/en-US/docs/Web/HTML',
          image: 'assets/img/html5.svg',
        },
        {
          name: 'CSS3',
          link: 'https://developer.mozilla.org/en-US/docs/Web/CSS',
          image: 'assets/img/css3.svg',
        },
        {
          name: 'JavaScript',
          link: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript',
          image: 'assets/img/js.svg',
        },
        {
          name: 'jQuery',
          link: 'https://jquery.com/',
          image: 'assets/img/jquery.svg',
        },
        {
          name: 'Visual Studio Code',
          link: 'https://code.visualstudio.com/',
          image: 'assets/img/vscode.svg',
        },
        {
          name: 'Github',
          link: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript',
          image: 'assets/img/github.svg',
        },
      ],
    },
  ];

  education: Array<any> = [
    {
      studied_at: 'OMU University',
      qualified: 'Bilgisayar Mühendisliği',
      time_period: '2019 - 2022',
      place: 'Ankara Türkiye',
    },
  ];

  reviews: Array<any> = [];
  expandedReviewIndex: number | null = null;

  toggleReview(index: number): void {
    this.expandedReviewIndex = this.expandedReviewIndex === index ? null : index;
  }
}
