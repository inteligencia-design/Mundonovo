const ROOT=new URL("./",self.location.href).href;
self.addEventListener("install",e=>e.waitUntil(self.skipWaiting()));
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("push",e=>{let d;try{d=e.data.json()}catch{return}if(!d||typeof d.title!=="string"||typeof d.body!=="string")return;let url;try{url=new URL(d.url);if(url.protocol!=="https:")return}catch{return}e.waitUntil(self.registration.showNotification(d.title,{body:d.body,icon:ROOT+"assets/mn-push-icon-192.png",tag:d.tag||"mn-push",data:{url:url.href},timestamp:Date.now()}))});
self.addEventListener("notificationclick",e=>{e.notification.close();let url;try{url=new URL(e.notification.data.url);if(url.protocol!=="https:")return}catch{return}e.waitUntil(self.clients.openWindow(url.href))});